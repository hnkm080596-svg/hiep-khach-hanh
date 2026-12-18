#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Slice C:
// - Strict zero-boot lazy-load check (preCastSectSheets === 0)
// - Grid 1A & 1B: All 9 Thieu Lam [1] Auto skills + Tinh Viem detonate + Sky Buddha Palm + Phong Ma cyclone
//   + Phuc Ma 18 Con climax (dedicated F9 button + Phuc Ma climax stamp) + HD-2D parry_clash deflect flash
// - Grid 2A & 2B: All 6 Vo Dang [1] Auto skills (incl. visible Thai Cuc Kiem casts 1-2 + Sword Array Climax
//   vs Thai Cuc Quyen Twin Yin-Yang Vortex Climax, Chan Vo flying sword + Grand Big Dipper Sword, Bat Quai Yin/Yang)
// - Grid 3: Live Overhead/Torso HD-2D Pixel Target-Stack Pip Clusters on Immortal Wooden Dummy
//   (Tam Gioi 1/2/3 embers, Chan Vo 3/6/7 Big Dipper stars, Bat Quai Yin/Yang half-orbs, zero nameplate occlusion)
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
const OUT_DIR = process.env.SLICE_C_QA_DIR || path.join(REPO_ROOT, 'test-results', 'slice-c-sect-qa')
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

const SECT_ASSET_RE = /\/assets\/hd2d\/fx\/(tl_|vd_|voy_stamp_climax_phuc_ma_con|voy_stamp_climax_thai_cuc_kiem|voy_stamp_climax_thai_cuc_quyen)/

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

async function computeCropBox(page, offX, offY, width = 780, height = 420, targetCore = null) {
  return page.evaluate(
    ({ dx, dy, w, h, pt }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const cxCore = pt ? pt.x : s?.lastSnapshot?.player?.x
      const cyCore = pt ? pt.y : s?.lastSnapshot?.player?.y
      const f = s?.projectCoreToCanvasFraction?.(cxCore, cyCore) ?? { nx: 0.45, ny: 0.56 }
      const cx = Math.round(f.nx * 1600)
      const fy = Math.round(f.ny * 900)
      return {
        x: Math.max(0, Math.min(1600 - w, cx + dx)),
        y: Math.max(0, Math.min(900 - h, fy + dy)),
        width: w,
        height: h,
      }
    },
    { dx: offX, dy: offY, w: width, h: height, pt: targetCore },
  )
}

async function captureSkillKeyframes(page, spec, cropBox) {
  // Warm up lazy-loaded WebP sheets once in live RAF before capturing deterministic keyframes.
  if (!spec.skipWarmup) {
    if (spec.quickClimaxSelector) {
      await page.locator(spec.quickClimaxSelector).evaluate((el) => el.click())
    } else {
      await page.locator(spec.selectSelector).evaluate((el) => el.click())
      if (spec.climax) {
        await page.waitForTimeout(240)
        await page.locator('[data-testid="live-tuner-skill-cast-climax"]').evaluate((el) => el.click())
      }
    }
    await page.waitForTimeout(950)
  }

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(16, 40)
  })

  if (spec.quickClimaxSelector) {
    await page.locator(spec.quickClimaxSelector).evaluate((el) => el.click())
  } else if (spec.climax) {
    await page.locator('[data-testid="live-tuner-skill-cast-climax"]').evaluate((el) => el.click())
  } else {
    if (spec.preClickCount) {
      for (let k = 0; k < spec.preClickCount; k += 1) {
        await page.locator(spec.selectSelector).evaluate((el) => el.click())
        await page.evaluate(() => window.__STEP_EXACT__(18, 45))
      }
    }
    await page.locator(spec.selectSelector).evaluate((el) => el.click())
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

  await page.evaluate(() => {
    window.__STEP_EXACT__(24, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[LIVE SKILL] ${spec.id} (${spec.sampleMs.join('/')}ms)`)
  return { id: spec.id, title: spec.title, frames: outPaths }
}

async function captureParryClashFlash(page, cropBox) {
  // Warm up combat/tl-staff-deflect-flash via live parry_clash event on hero, then capture crisp deterministic frames.
  const triggerParry = () => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const rt = s?.initData?.coordinator?.combatRuntime
    const p = s?.lastSnapshot?.player
    if (!rt || !p) return false
    const seq = 90000 + Math.floor(Math.random() * 9000)
    rt.pendingVfxEvents.push({
      id: `slice_c_parry_${seq}`,
      seq,
      kind: 'parry_clash',
      burstKind: 'parry_clash',
      vfxPackId: null,
      x: p.x + 28,
      y: p.y,
      fromX: p.x,
      fromY: p.y,
      rotationRad: 0,
      radiusPx: 64,
      worldScale: 1.0,
      anchorPlane: 'body_25d',
      verticalOffsetPx: -14,
      element: 'metal',
      delayMs: 0,
      ttlMs: 420,
    })
    return true
  }
  await page.evaluate(triggerParry)
  await page.waitForTimeout(800)

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(14, 40)
  })
  await page.evaluate(triggerParry)
  await page.waitForTimeout(20)

  const sampleMs = [60, 160, 290]
  const outPaths = []
  let elapsedMs = 0
  for (const targetMs of sampleMs) {
    const deltaMs = Math.max(12, targetMs - elapsedMs)
    const substeps = Math.max(1, Math.ceil(deltaMs / 25))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: substeps, ms: deltaMs / substeps })
    elapsedMs = targetMs
    const fp = path.join(RAW_DIR, `tl_parry_deflect_t${targetMs}ms.png`)
    await page.screenshot({ path: fp, clip: cropBox, animations: 'allow' })
    outPaths.push({ label: `${targetMs}ms`, path: fp })
  }

  await page.evaluate(() => {
    window.__STEP_EXACT__(20, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log('[LIVE PARRY] tl_staff_deflect_flash captured')
  return {
    id: 'tl_parry_deflect',
    title: '13. Phuc Ma Staff Deflection Flash (HD-2D parry_clash replacing 3D dome)',
    frames: outPaths,
  }
}

async function captureChanVoTrigramSpark(page, cropBox) {
  const triggerTrigram = () => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const rt = s?.initData?.coordinator?.combatRuntime
    const p = s?.lastSnapshot?.player
    if (!rt || !p) return false
    const seq = 92000 + Math.floor(Math.random() * 7000)
    rt.pendingVfxEvents.push({
      id: `slice_c_trigram_${seq}`,
      seq,
      kind: 'skill_burst',
      burstKind: 'vd_cv_trigram_spark',
      vfxPackId: null,
      x: p.x + 115,
      y: p.y,
      fromX: p.x,
      fromY: p.y,
      rotationRad: 0,
      radiusPx: 68,
      worldScale: 0.95,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      element: 'water',
      delayMs: 0,
      ttlMs: 460,
    })
    return true
  }
  await page.evaluate(triggerTrigram)
  await page.waitForTimeout(700)
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(14, 40)
  })
  await page.evaluate(triggerTrigram)
  await page.waitForTimeout(20)
  const sampleMs = [70, 170, 310]
  const outPaths = []
  let elapsedMs = 0
  for (const targetMs of sampleMs) {
    const deltaMs = Math.max(12, targetMs - elapsedMs)
    const substeps = Math.max(1, Math.ceil(deltaMs / 25))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: substeps, ms: deltaMs / substeps })
    elapsedMs = targetMs
    const fp = path.join(RAW_DIR, `vd_trigram_spark_t${targetMs}ms.png`)
    await page.screenshot({ path: fp, clip: cropBox, animations: 'allow' })
    outPaths.push({ label: `${targetMs}ms`, path: fp })
  }
  await page.evaluate(() => {
    window.__STEP_EXACT__(20, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log('[LIVE TRIGRAM] vd_cv_trigram_spark captured')
  return {
    id: 'vd11c_trigram_spark',
    title: '11C. Chan Vo Per-Stack Bagua Trigram Spark (Ground HD-2D Seal)',
    frames: outPaths,
  }
}

async function captureNightOrbitAndBossPips(page) {
  // Capture Night + Orbited (+40 deg) climaxes & horizontal pixel projectiles in Lac Duong to verify
  // zero Bloom washout and zero axial-billboard flip glitches.
  await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    s?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'clear' })
    s?.setCameraOrbitOverride?.(40, 24, 24.5)
  })
  await page.waitForTimeout(650)

  const orbitCrop = await computeCropBox(page, -180, -330, 820, 440)
  const rows = []

  await page.locator('[data-testid="live-tuner-skill-tab-thieu_lam"]').click()
  await page.waitForTimeout(200)
  rows.push(await captureSkillKeyframes(page, {
    id: 'no_tl_sky_palm',
    title: 'N1. NIGHT +40deg: Sky Buddha Palm Climax (Zero Bloom Blowout, Smooth Wake)',
    quickClimaxSelector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]',
    skipWarmup: true,
    sampleMs: [120, 260, 410],
  }, orbitCrop))
  rows.push(await captureSkillKeyframes(page, {
    id: 'no_tl_tam_gioi_proj',
    title: 'N2. NIGHT +40deg: Tam Gioi 3-Fan Horizontal Pixel Waves (Zero Axial Flip)',
    selectSelector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]',
    skipWarmup: true,
    sampleMs: [110, 240, 390],
  }, orbitCrop))

  await page.locator('[data-testid="live-tuner-skill-tab-vo_dang"]').click()
  await page.waitForTimeout(200)
  rows.push(await captureSkillKeyframes(page, {
    id: 'no_vd_bac_dau',
    title: 'N3. NIGHT +40deg: Bac Dau Grand Descending Sword (Intact Pommel + Constellation)',
    quickClimaxSelector: '[data-testid="live-tuner-climax-vd_chan_vo_that_tiet_kiem"]',
    skipWarmup: true,
    sampleMs: [110, 250, 400],
  }, orbitCrop))
  rows.push(await captureSkillKeyframes(page, {
    id: 'no_vd_tck_vs_tcq',
    title: 'N4. NIGHT +40deg: Thai Cuc Kiem Sword Array vs Thai Cuc Quyen Vortex',
    quickClimaxSelector: '[data-testid="live-tuner-climax-vo_dang_thai_cuc_kiem"]',
    skipWarmup: true,
    sampleMs: [120, 240, 380],
  }, orbitCrop))
  const tcqNight = await captureSkillKeyframes(page, {
    id: 'no_vd_tcq_vortex',
    title: 'N5. NIGHT +40deg: Thai Cuc Quyen Twin Yin-Yang Palm Vortex + Flying Sword',
    quickClimaxSelector: '[data-testid="live-tuner-climax-vo_dang_thai_cuc_quyen"]',
    skipWarmup: true,
    sampleMs: [120, 240, 380],
  }, orbitCrop)
  rows.push(tcqNight)

  // Restore daytime clear lighting & yaw=0 before moving on to starter_zone target-stack pips.
  await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
    s?.setCameraOrbitOverride?.(0, 24, 24.5)
  })
  await page.waitForTimeout(350)
  return rows
}

async function captureBossMultiStackRow(page, dummyTarget) {
  // Temporarily elevate the live target to a scaled Boss (boss_gold_metal, ~2.17m) so we can visually verify
  // live boss-tier Target-Stack Pip placement above boss crown and cleanly below boss nameplate + multi-stack layout!
  const origState = await page.evaluate((enemyId) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const rt = s?.initData?.coordinator?.combatRuntime
    const enemy = rt?.enemies?.find?.((e) => e.id === enemyId)
    if (!enemy) return null
    const saved = {
      tier: enemy.spawnSpec.tier,
      spritePackId: enemy.spawnSpec.spritePackId,
      displayName: enemy.spawnSpec.displayName,
    }
    enemy.spawnSpec = {
      ...enemy.spawnSpec,
      tier: 'boss',
      spritePackId: 'boss_gold_metal',
      displayName: 'Kim Mao Su Vuong',
    }
    return saved
  }, dummyTarget.id)

  if (!origState) return null
  // Let live RAF load boss_gold_metal Rig2D sprite sheet cleanly before freezing.
  await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
  await page.waitForTimeout(1600)
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(12, 40)
  })

  const bossCrop = await computeCropBox(page, -270, -355, 540, 420, { x: dummyTarget.x, y: dummyTarget.y })
  const shotBoss = async (shotId, entries, stepFrames) => {
    await page.evaluate(({ enemyId, list }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const v34 = s?.initData?.coordinator?.combatRuntime?.v34Effects
      if (!v34?.targetStacks) return
      v34.targetStacks.clear()
      for (const item of list) {
        v34.targetStacks.set(`${enemyId}|${item.stackKey}`, {
          stackKey: item.stackKey,
          stacks: item.stacks,
          maxStacks: item.maxStacks,
          remainingSec: 12,
        })
      }
    }, { enemyId: dummyTarget.id, list: entries })
    await page.evaluate((n) => window.__STEP_EXACT__(n, 45), stepFrames)
    const fp = path.join(RAW_DIR, `boss_pip_${shotId}.png`)
    await page.screenshot({ path: fp, clip: bossCrop, animations: 'allow' })
    return fp
  }

  const row = {
    id: 'pip_boss_multi',
    title: 'N6. LIVE BOSS (2.17m Kim Mao Su Vuong): Single & Simultaneous Multi-Stack Pips Below Boss Nameplate!',
    frames: [
      { label: 'Boss 6/7 Chan Vo', path: await shotBoss('cv6', [{ stackKey: 'bac_dau_that_tinh', stacks: 6, maxStacks: 7 }], 7) },
      {
        label: 'Boss 2-Stack',
        path: await shotBoss('multi2', [
          { stackKey: 'tam_gioi_tinh_viem', stacks: 2, maxStacks: 3 },
          { stackKey: 'luong_nghi_chan', stacks: 1, maxStacks: 2 },
        ], 7),
      },
      {
        label: 'Boss 3-Stack',
        path: await shotBoss('multi3', [
          { stackKey: 'tam_gioi_tinh_viem', stacks: 2, maxStacks: 3 },
          { stackKey: 'bac_dau_that_tinh', stacks: 6, maxStacks: 7 },
          { stackKey: 'luong_nghi_chan', stacks: 1, maxStacks: 2 },
        ], 7),
      },
    ],
  }

  await page.evaluate(({ enemyId, saved }) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const rt = s?.initData?.coordinator?.combatRuntime
    const enemy = rt?.enemies?.find?.((e) => e.id === enemyId)
    if (enemy) enemy.spawnSpec = { ...enemy.spawnSpec, ...saved }
    rt?.v34Effects?.targetStacks?.clear?.()
  }, { enemyId: dummyTarget.id, saved: origState })
  return row
}

async function captureStackPipsGrid(page) {
  // Switch back to zone_starter_courtyard (Ngo Dong Thon) where the live Immortal Wooden Dummy stands at (1877, 1395).
  const tpStarter = page.locator('[data-testid="live-tuner-teleport-zone_starter_courtyard"]')
  if ((await tpStarter.count()) > 0 && !(await tpStarter.isDisabled())) {
    await tpStarter.evaluate((el) => el.click())
  } else {
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.initData?.coordinator?.teleportToZone?.('zone_starter_courtyard')
    })
  }
  await page.waitForFunction(
    () => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const curtain = document.querySelector('[data-testid="world-zone-transition-curtain"], .zone-transition-curtain')
      const curtainVisible = curtain ? window.getComputedStyle(curtain).opacity !== '0' && window.getComputedStyle(curtain).display !== 'none' : false
      return s?.activeRenderedZoneId === 'zone_starter_courtyard' && (s?.lastSnapshot?.enemies?.length ?? 0) > 0 && !curtainVisible
    },
    null,
    { timeout: 30_000 },
  )
  // Wait for arrival reform beam + cloud curtain fade-out to complete 100% cleanly before freezing RAF.
  await page.waitForTimeout(5500)

  // Move player cleanly beside the Immortal Wooden Dummy and select it so its nameplate & HP bar are visible.
  const dummyTarget = await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    const rt = coord?.combatRuntime
    const dummy = s?.lastSnapshot?.enemies?.find((e) => e.alive && (e.templateId === 'moc_nhan_za001' || e.isImmortalDummy)) ?? s?.lastSnapshot?.enemies?.find((e) => e.alive)
    if (!rt || !dummy) return null
    // Position hero 135px west of dummy so arrival aura never touches dummy and both sit cleanly in courtyard frame.
    const worldSlice = coord.slices?.world
    if (worldSlice) {
      worldSlice.position.x = dummy.x - 135
      worldSlice.position.y = dummy.y
    }
    if (rt.playerActor?.position) {
      rt.playerActor.position.x = dummy.x - 135
      rt.playerActor.position.y = dummy.y
    }
    coord.dispatchCommand({ kind: 'select_target', actorId: dummy.id })
    s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
    s?.setCameraOrbitOverride?.(0, 22, 22.0)
    return { id: dummy.id, x: dummy.x, y: dummy.y }
  })
  if (!dummyTarget) throw new Error('No live enemy target found in starter_zone for target-stack pip capture')
  await page.waitForTimeout(1600)

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(14, 40)
  })

  // Tall centered crop showing BOTH the Wooden Dummy's full Vietnamese nameplate/HP bar AND the pixel pip cluster below it!
  const pipCrop = await computeCropBox(page, -240, -310, 500, 380, { x: dummyTarget.x, y: dummyTarget.y })

  const setStacksAndShot = async (shotId, entries, stepFrames = 6) => {
    await page.evaluate(({ enemyId, list }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const v34 = s?.initData?.coordinator?.combatRuntime?.v34Effects
      if (!v34?.targetStacks) return
      v34.targetStacks.clear()
      for (const item of list) {
        v34.targetStacks.set(`${enemyId}|${item.stackKey}`, {
          stackKey: item.stackKey,
          stacks: item.stacks,
          maxStacks: item.maxStacks,
          remainingSec: 12,
        })
      }
    }, { enemyId: dummyTarget.id, list: entries })
    await page.evaluate((n) => window.__STEP_EXACT__(n, 45), stepFrames)
    const fp = path.join(RAW_DIR, `pip_${shotId}.png`)
    await page.screenshot({ path: fp, clip: pipCrop, animations: 'allow' })
    return fp
  }

  const rows = [
    {
      id: 'pip_tam_gioi',
      title: '1. Tam Gioi Tinh Viem (3 Crimson-Gold Lotus Embers: 1/3 -> 2/3 -> Flashing 3/3)',
      frames: [
        { label: '1/3 Ember', path: await setStacksAndShot('tg_1', [{ stackKey: 'tam_gioi_tinh_viem', stacks: 1, maxStacks: 3 }], 4) },
        { label: '2/3 Primed', path: await setStacksAndShot('tg_2', [{ stackKey: 'tam_gioi_tinh_viem', stacks: 2, maxStacks: 3 }], 4) },
        { label: '3/3 Flashing', path: await setStacksAndShot('tg_3', [{ stackKey: 'tam_gioi_tinh_viem', stacks: 3, maxStacks: 3 }], 7) },
      ],
    },
    {
      id: 'pip_chan_vo',
      title: '2. Chan Vo Bac Dau That Tinh (7 Big Dipper Constellation Stars: 3/7 -> 6/7 Gold -> 7/7 Gold)',
      frames: [
        { label: '3/7 Dipper', path: await setStacksAndShot('cv_3', [{ stackKey: 'bac_dau_that_tinh', stacks: 3, maxStacks: 7 }], 4) },
        { label: '6/7 Priming', path: await setStacksAndShot('cv_6', [{ stackKey: 'bac_dau_that_tinh', stacks: 6, maxStacks: 7 }], 7) },
        { label: '7/7 Full Gold', path: await setStacksAndShot('cv_7', [{ stackKey: 'bac_dau_that_tinh', stacks: 7, maxStacks: 7 }], 7) },
      ],
    },
    {
      id: 'pip_bat_quai',
      title: '3. Bat Quai Luong Nghi Chan (Yin Azure-Ink & Yang Amber-White Half-Orbs: Orbit -> Locked)',
      frames: [
        { label: '1/2 Orbit A', path: await setStacksAndShot('bq_1a', [{ stackKey: 'luong_nghi_chan', stacks: 1, maxStacks: 2 }], 2) },
        { label: '1/2 Orbit B', path: await setStacksAndShot('bq_1b', [{ stackKey: 'luong_nghi_chan', stacks: 1, maxStacks: 2 }], 5) },
        { label: '2/2 Locked', path: await setStacksAndShot('bq_2', [{ stackKey: 'luong_nghi_chan', stacks: 2, maxStacks: 2 }], 5) },
      ],
    },
  ]

  const bossMultiRow = await captureBossMultiStackRow(page, dummyTarget)

  await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    s?.initData?.coordinator?.combatRuntime?.v34Effects?.targetStacks?.clear?.()
    window.__STEP_EXACT__(6, 40)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log('[LIVE PIPS] Captured all 3 Target-Stack Pip Clusters on live Immortal Wooden Dummy + Live Scaled Boss')
  return { rows, bossMultiRow }
}

function packShowcaseGrid(pythonBin, title, items, outPath, tileW = 440, tileH = 244) {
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
    '    draw.rectangle([x0 + 4, cy + 4, x0 + 96, cy + 20], fill=(12, 16, 22, 210))',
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
    const loadedSectSheets = new Set()
    const failedSectSheets = []
    page.on('response', (resp) => {
      const respUrl = resp.url()
      if (!SECT_ASSET_RE.test(respUrl)) return
      const name = respUrl.split('/').pop().split('?')[0]
      if (resp.status() === 200) loadedSectSheets.add(name)
      else failedSectSheets.push(`${name}:${resp.status()}`)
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
    await page.waitForTimeout(2400)

    // Strict zero-boot lazy-load verification
    const preCastSectSheets = loadedSectSheets.size
    console.log(`[LAZY BOOT CHECK] preCastSectSheets=${preCastSectSheets}`)
    if (preCastSectSheets !== 0) {
      throw new Error(`Lazy-load violated: eagerly preloaded ${[...loadedSectSheets].join(', ')}`)
    }

    // Step slightly north into the open sunlit stone plaza for unobstructed combat silhouettes.
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(460)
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

    const meleeCrop = await computeCropBox(page, -200, -290, 780, 420)
    const rangedCrop = await computeCropBox(page, -110, -290, 840, 420)
    const skyCrop = await computeCropBox(page, -150, -340, 820, 450)

    // --- GRID 1: ALL 9 THIEU LAM [1] AUTO SKILLS + CLIMAXES + DEFLECT FLASH ---
    await page.locator('[data-testid="live-tuner-skill-tab-thieu_lam"]').click()
    await page.waitForTimeout(250)

    const TL_SPECS_A = [
      { id: 'tl01_phuc_ma_dao', title: '1. Phuc Ma Dao (Golden-Iron Saber Slash + Forge Sparks)', selectSelector: '[data-testid="live-tuner-skill-tl_phuc_ma_dao"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'tl02_thien_truc', title: '2. Thien Truc Tuyet Dao (Ember Arc + Horizontal Crescent Wave)', selectSelector: '[data-testid="live-tuner-skill-tl_thien_truc_tuyet_dao"]', climax: false, crop: rangedCrop, sampleMs: [100, 250, 430] },
      { id: 'tl03a_tam_gioi', title: '3A. Tam Gioi Quy Thien (Crimson-Gold Cleave + 3-Fan Waves)', selectSelector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]', climax: false, crop: rangedCrop, sampleMs: [100, 240, 410] },
      { id: 'tl03b_tinh_viem', title: '3B. Tam Gioi Climax - Tinh Viem! (Lotus Mandala + Flame Pillar)', quickClimaxSelector: '[data-testid="live-tuner-climax-tl_tam_gioi_quy_thien"]', crop: meleeCrop, sampleMs: [90, 210, 360] },
      { id: 'tl04a_la_han_claw', title: '4A. La Han Phuc Ho Quyen (Stage 1-2 Curved Tiger-Claw Shockwave)', selectSelector: '[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]', climax: false, crop: meleeCrop, sampleMs: [80, 180, 300] },
      { id: 'tl04b_la_han_shoulder', title: '4B. La Han Phuc Ho Quyen (Stage 3 Heavy Shoulder Triple Shockwaves)', selectSelector: '[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]', climax: false, skipWarmup: true, crop: meleeCrop, sampleMs: [80, 180, 300] },
      { id: 'tl05_dai_luc', title: '5. Dai Luc Kim Cang Chuong (Golden Vajra Shock Arcs + Seal)', selectSelector: '[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
    ]
    const TL_SPECS_B = [
      { id: 'tl06a_ban_nhuoc', title: '6A. La Han Ban Nhuoc Chuong (Fiery Vajra Palm Shockwave)', selectSelector: '[data-testid="live-tuner-skill-thieu_lam_ban_nhuoc_chuong"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 320] },
      { id: 'tl06b_sky_palm', title: '6B. Ban Nhuoc Cast 3 Climax - Sky Buddha Palm Seal + Crater!', quickClimaxSelector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]', crop: skyCrop, sampleMs: [110, 250, 400] },
      { id: 'tl07_vi_da', title: '7. Vi Da Tao Duong Con (Wooden-Bronze Staff Sweep + Dust)', selectSelector: '[data-testid="live-tuner-skill-vi_da_tao_duong"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'tl08_phong_ma', title: '8. Phong Ma Toan Truong (360 HD-2D Spinning Staff Cyclone)', selectSelector: '[data-testid="live-tuner-skill-phong_ma_toan_truong"]', climax: false, crop: meleeCrop, sampleMs: [90, 210, 350] },
      { id: 'tl09a_phuc_ma_18', title: '9A. Phuc Ma Thap Bat Con (Multi-Sweep Staff Spin + Slams)', selectSelector: '[data-testid="live-tuner-skill-thieu_lam_phuc_ma_thap_bat_con"]', climax: false, crop: meleeCrop, sampleMs: [90, 220, 380] },
      { id: 'tl09b_phuc_ma_climax', title: '9B. Phuc Ma 18 Con Climax (Vajra Slam + Dedicated Phuc Ma Stamp!)', quickClimaxSelector: '[data-testid="live-tuner-climax-thieu_lam_phuc_ma_thap_bat_con"]', crop: skyCrop, sampleMs: [90, 210, 360] },
    ]

    const tlGroupA = []
    for (const s of TL_SPECS_A) tlGroupA.push(await captureSkillKeyframes(page, s, s.crop))
    const tlGroupB = []
    for (const s of TL_SPECS_B) tlGroupB.push(await captureSkillKeyframes(page, s, s.crop))
    tlGroupB.push(await captureParryClashFlash(page, meleeCrop))

    // --- GRID 2: ALL 6 VO DANG [1] AUTO SKILLS + SPLIT CLIMAXES ---
    await page.locator('[data-testid="live-tuner-skill-tab-vo_dang"]').click()
    await page.waitForTimeout(250)

    const VD_SPECS_A = [
      { id: 'vd10_than_mon', title: '10. Nhieu Nhu Chi Kiem (Progressive Sine-Wave Snap Slash)', selectSelector: '[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]', climax: false, crop: meleeCrop, sampleMs: [80, 170, 290] },
      { id: 'vd11a_chan_vo', title: '11A. Chan Vo That Tiet Kiem (Horizontal Pixel Flying Sword + Arrival Hit)', selectSelector: '[data-testid="live-tuner-skill-vd_chan_vo_that_tiet_kiem"]', climax: false, crop: rangedCrop, sampleMs: [120, 270, 440] },
      { id: 'vd11b_bac_dau', title: '11B. Chan Vo 7th-Hit Climax - Grand Big Dipper Descending Sword!', quickClimaxSelector: '[data-testid="live-tuner-climax-vd_chan_vo_that_tiet_kiem"]', crop: skyCrop, sampleMs: [110, 250, 410] },
      { id: 'vd12a_thai_cuc_kiem', title: '12A. Thai Cuc Kiem Casts 1-2 (FIXED VISIBLE Ink-Azure Sword-Silk Arc!)', selectSelector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_kiem"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'vd12b_tck_climax', title: '12B. Thai Cuc Kiem Climax - 6-Sword Spinning Taiji Array + Azure Stamp!', quickClimaxSelector: '[data-testid="live-tuner-climax-vo_dang_thai_cuc_kiem"]', crop: meleeCrop, sampleMs: [90, 220, 380] },
    ]
    const VD_SPECS_B = [
      { id: 'vd13_mien_chuong', title: '13. Vo Dang Mien Chuong (Flowing Cloud-Water Silk Palm Wave)', selectSelector: '[data-testid="live-tuner-skill-vo_dang_mien_chuong"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'vd14a_bat_quai_yin', title: '14A. Bat Quai Du Than Chuong - Yin Azure-Ink Pulse', selectSelector: '[data-testid="live-tuner-skill-vd_bat_quai_du_than_chuong"]', climax: false, preClickCount: 1, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'vd14b_bat_quai_yang', title: '14B. Bat Quai Du Than Chuong - Yang Amber-Gold Pulse', selectSelector: '[data-testid="live-tuner-skill-vd_bat_quai_du_than_chuong"]', climax: false, skipWarmup: true, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'vd14c_luong_nghi', title: '14C. Bat Quai Climax - Luong Nghi Chan Yin-Yang Detonation!', quickClimaxSelector: '[data-testid="live-tuner-climax-vd_bat_quai_du_than_chuong"]', crop: meleeCrop, sampleMs: [90, 210, 360] },
      { id: 'vd15a_thai_cuc_quyen', title: '15A. Thai Cuc Quyen Casts 1-2 (Ink-Jade Circular Taiji Palm Push)', selectSelector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_quyen"]', climax: false, crop: meleeCrop, sampleMs: [90, 190, 310] },
      { id: 'vd15b_tcq_climax', title: '15B. Thai Cuc Quyen Climax - Twin Yin-Yang Palm Vortex + Jade Stamp!', quickClimaxSelector: '[data-testid="live-tuner-climax-vo_dang_thai_cuc_quyen"]', crop: meleeCrop, sampleMs: [90, 220, 380] },
    ]

    const vdGroupA = []
    for (const s of VD_SPECS_A) vdGroupA.push(await captureSkillKeyframes(page, s, s.crop))
    vdGroupA.push(await captureChanVoTrigramSpark(page, meleeCrop))
    const vdGroupB = []
    for (const s of VD_SPECS_B) vdGroupB.push(await captureSkillKeyframes(page, s, s.crop))

    // --- GRID 4A: NIGHT LIGHTING + ORBITED (+40 deg) CAMERA CLIMAX & AXIAL PROJECTILE QA ---
    const nightOrbitRows = await captureNightOrbitAndBossPips(page)

    // --- GRID 3 + GRID 4B: LIVE TARGET-STACK PIP CLUSTERS ON IMMORTAL WOODEN DUMMY + LIVE BOSS ---
    const { rows: pipRows, bossMultiRow } = await captureStackPipsGrid(page)
    if (bossMultiRow) nightOrbitRows.push(bossMultiRow)

    const loadedList = [...loadedSectSheets].sort()
    console.log(`[LAZY POST CHECK] preCastSectSheets=${preCastSectSheets}, postCastSectSheets=${loadedList.length}, failed=${failedSectSheets.length}`)
    if (failedSectSheets.length > 0) {
      throw new Error(`Failed Sect HD-2D sheets: ${failedSectSheets.join(', ')}`)
    }
    if (loadedList.length < 40) {
      throw new Error(`Expected >= 40 lazy-loaded Slice C Sect sheets/stamps, got ${loadedList.length}: ${loadedList.join(', ')}`)
    }

    const pythonBin = resolvePythonBin()
    const gridTlA = path.join(OUT_DIR, 'slice_c_live_thieu_lam_grid_a.png')
    const gridTlB = path.join(OUT_DIR, 'slice_c_live_thieu_lam_grid_b.png')
    const gridVdA = path.join(OUT_DIR, 'slice_c_live_vo_dang_grid_a.png')
    const gridVdB = path.join(OUT_DIR, 'slice_c_live_vo_dang_grid_b.png')
    const gridPips = path.join(OUT_DIR, 'slice_c_live_stack_pips_grid.png')
    const gridNightOrbit = path.join(OUT_DIR, 'slice_c_live_night_orbit_boss_grid.png')

    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: THIEU LAM GRID A (PHUC MA DAO, THIEN TRUC, TAM GIOI + TINH VIEM, LA HAN, DAI LUC)', tlGroupA, gridTlA)
    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: THIEU LAM GRID B (BAN NHUOC + SKY BUDDHA PALM, VI DA, PHONG MA, PHUC MA 18 + DEFLECT)', tlGroupB, gridTlB)
    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: VO DANG GRID A (NHIEU NHU, CHAN VO + TRIGRAM + BAC DAU SWORD, THAI CUC KIEM + ARRAY)', vdGroupA, gridVdA)
    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: VO DANG GRID B (MIEN CHUONG, BAT QUAI YIN/YANG + LUONG NGHI, THAI CUC QUYEN + VORTEX)', vdGroupB, gridVdB)
    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: OVERHEAD/TORSO HD-2D PIXEL TARGET-STACK PIPS (TAM GIOI, CHAN VO, BAT QUAI - SRGB)', pipRows, gridPips, 420, 298)
    packShowcaseGrid(pythonBin, 'SLICE C LIVE WEBGL2: NIGHT +40deg ORBIT CLIMAXES / PROJECTILES & LIVE BOSS MULTI-STACK PIPS', nightOrbitRows, gridNightOrbit, 440, 260)

    console.log(`[GRID TL A] ${gridTlA}`)
    console.log(`[GRID TL B] ${gridTlB}`)
    console.log(`[GRID VD A] ${gridVdA}`)
    console.log(`[GRID VD B] ${gridVdB}`)
    console.log(`[GRID PIPS] ${gridPips}`)
    console.log(`[GRID NIGHT/ORBIT/BOSS] ${gridNightOrbit}`)
    console.log(`SLICE_C_CAPTURE_DONE errors=${JSON.stringify(runtimeErrors)}`)
    if (runtimeErrors.length > 0) exitCode = 1
  } catch (err) {
    console.error('[SLICE C QA FAILED]', err)
    if (runtimeErrors.length > 0) console.error('[RUNTIME ERRORS]', runtimeErrors)
    exitCode = 1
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
