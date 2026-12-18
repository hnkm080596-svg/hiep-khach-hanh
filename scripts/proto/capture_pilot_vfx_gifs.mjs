#!/usr/bin/env node
// Deterministic 16 FPS live WebGL2 capture for Pilot #1 (Kiem Phap Co Ban Vo Y) and Pilot #2 (Lang Ba Vi Bo).
// Drives real F9 -> Thu Chieu Vo Hoc UI inside sunlit town_lac_duong courtyard using manual-RAF frame stepping.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire('E:\\HiepKhachHanh\\package.json')
const { chromium } = require('playwright')

const BASE_URL = process.env.PILOT_URL || 'http://127.0.0.1:4173/'
const OUT_ROOT =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pilot_vfx\\raw'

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
            /* ignore */
          }
        }
      }
    } finally {
      inStep = false
    }
    return virtualTs
  }
}

function waitForServer(url, timeoutMs = 45_000) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume()
        if (res.statusCode && res.statusCode < 500) resolve()
        else if (Date.now() - start > timeoutMs) reject(new Error(`Server status ${res.statusCode}`))
        else setTimeout(attempt, 300)
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error('Dev server timeout'))
        else setTimeout(attempt, 300)
      })
    }
    attempt()
  })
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
  if (await confirmBtn.isVisible().catch(() => false)) await confirmBtn.click()
  await page.locator('.wuxia-status[data-ready="true"]').waitFor({ state: 'attached', timeout: 45_000 })
  const offlineBtn = page.locator('[data-testid="btn-close-offline-report"], [data-testid="btn-confirm-offline-report"]')
  if ((await offlineBtn.count()) > 0 && await offlineBtn.first().isVisible().catch(() => false)) {
    await offlineBtn.first().click()
  }
}

async function captureClip(page, name, totalFrames, cropBox, triggerAtFrame, skillBtnSelector) {
  const dir = path.join(OUT_ROOT, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })

  // Hide F9 panel visually during frame captures so right side is 100% unobstructed.
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(12, 32)
  })

  for (let k = 0; k < totalFrames; k += 1) {
    if (k === triggerAtFrame) {
      await page.locator(skillBtnSelector).click()
      await page.waitForTimeout(25)
    }
    if (k > 0) {
      await page.evaluate(() => window.__STEP_EXACT__(2, 31))
    }
    const framePath = path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`)
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 92, clip: cropBox, animations: 'allow' })
  }

  await page.evaluate(() => {
    window.__STEP_EXACT__(18, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[CAPTURED] ${name} (${totalFrames} frames @ 16 FPS)`)
}

async function main() {
  fs.mkdirSync(OUT_ROOT, { recursive: true })
  await waitForServer(BASE_URL)
  const runtimeErrors = []
  const channel = process.env.PLAYWRIGHT_CHANNEL?.trim() || (process.platform === 'win32' ? 'msedge' : undefined)
  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  })

  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
    const page = await context.newPage()
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    await page.addInitScript(RAF_INIT)
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)

    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 15_000 })
    await page.locator('[data-testid="live-tuner-quality-high"]').click()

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
    await page.waitForTimeout(3500)

    await page.locator('[data-testid="live-tuner-aura-off"]').click()
    await page.locator('[data-testid="live-tuner-skill-section"]').scrollIntoViewIfNeeded()
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').click()
    await page.waitForTimeout(400)

    // Trigger warm preload of fx sheets before capturing manual-RAF frames so zero cold-fetch misses happen!
    await page.locator('[data-testid="live-tuner-skill-skill_basic_kiem_phap"]').click()
    await page.waitForTimeout(1100)
    await page.locator('[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]').click()
    await page.waitForTimeout(1200)

    // Frame close enough to inspect pixel sharpness, overhead clearance to nameplate, forward slash, and dash afterimages!
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setCameraOrbitOverride?.(0, 24, 17.5)
    })
    await page.waitForTimeout(450)

    const { cropKiem, cropLangBa } = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const f = s?.projectCoreToCanvasFraction?.(s.lastSnapshot.player.x, s.lastSnapshot.player.y) ?? { nx: 0.5, ny: 0.58 }
      const cx = Math.round(f.nx * 1600)
      const fy = Math.round(f.ny * 900)
      return {
        cropKiem: {
          x: Math.max(0, Math.min(1600 - 560, cx - 160)),
          y: Math.max(0, Math.min(900 - 430, fy - 355)),
          width: 560,
          height: 430,
        },
        cropLangBa: {
          x: Math.max(0, Math.min(1600 - 640, cx - 140)),
          y: Math.max(0, Math.min(900 - 390, fy - 300)),
          width: 640,
          height: 390,
        },
      }
    })
    console.log('CROPS', JSON.stringify({ cropKiem, cropLangBa }))

    // Pilot #1: Kiem Phap Co Ban (17 frames: f0 drop, f1 idle, f2 cast -> f16 fade)
    await captureClip(page, 'pilot_kiem_voy', 17, cropKiem, 2, '[data-testid="live-tuner-skill-skill_basic_kiem_phap"]')

    // Wait a moment for clean calm idle return before Pilot #2
    await page.waitForTimeout(700)

    // Pilot #2: Lang Ba Vi Bo (19 frames: f0 drop, f1 idle, f2 dash -> f18 settle)
    await captureClip(page, 'pilot_lang_ba', 19, cropLangBa, 2, '[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]')

    console.log('PILOT_CAPTURE_OK errors=' + JSON.stringify(runtimeErrors))
    if (runtimeErrors.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
