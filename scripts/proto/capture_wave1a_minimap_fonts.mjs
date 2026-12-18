#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 1A:
// - Unified Song-Ming minimap + 14 baked terrain maps + frameless Vo Do Chi Nam across 4 zones
// - Unified bundled Vietnamese fonts (Source Serif 4 + UTM OngDoGia) + NFC normalization + zero diacritic clipping
// Serves dist/ via vite preview bound strictly to 127.0.0.1 and kills preview cleanly via taskkill /F /T /PID.

import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave1a-minimap-fonts')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const SAVE_KEY = 'hiep_khach_hanh.save.v1.guest'
const PENDING_KEY = '__hkh_e2e_pending_guest_save_override__'
const TALL_VI_NAME_NFC = 'Nguyễn Thế Ẩn Ức'
const TALL_VI_NAME_NFD = TALL_VI_NAME_NFC.normalize('NFD')

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

async function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // retry until preview listens
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Timed out waiting for preview server at ${url}`)
}

function killProcessTree(child) {
  if (!child || !child.pid) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' })
  } else {
    try {
      child.kill('SIGTERM')
    } catch {
      // ignore if already stopped
    }
  }
}

async function waitForWorldReady(page, expectedZoneText) {
  await page.waitForFunction(
    (expected) => {
      const status = document.querySelector('.wuxia-status')
      const zoneEl = document.querySelector('[data-testid="hud-zone"]')
      return (
        status?.getAttribute('data-ready') === 'true' &&
        zoneEl?.textContent?.trim() === expected
      )
    },
    expectedZoneText,
    { timeout: 35_000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
    const img = document.querySelector('img.mm-frame-overlay')
    if (img && !img.complete) {
      await new Promise((r) => {
        img.addEventListener('load', r, { once: true })
        img.addEventListener('error', r, { once: true })
      })
    }
  })
  // Allow WebGL2 scene, terrain, NPCs, and font-ready 3D label repaint to settle cleanly
  await page.waitForTimeout(1800)
}

async function measureHudGeometry(page) {
  return page.evaluate(() => {
    const getRect = (sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r
        ? {
            left: Math.round(r.left),
            top: Math.round(r.top),
            right: Math.round(r.right),
            bottom: Math.round(r.bottom),
            width: Math.round(r.width),
            height: Math.round(r.height),
          }
        : null
    }
    const topLeft = getRect('[data-testid="world-top-left-dock"]')
    const minimap = getRect('[data-testid="btn-open-relays"]')
    const advisor = getRect('[data-testid="hud-bottleneck-advisor"]')
    const chat = getRect('[data-testid="world-chat-card"]')
    const minimapHref = document.querySelector('[data-testid="minimap-svg"] image')?.getAttribute('href') || null
    const loadedFonts = Array.from(document.fonts)
      .filter((f) => f.status === 'loaded')
      .map((f) => `${f.family}:${f.weight}:${f.style}`)
    return {
      topLeft,
      minimap,
      advisor,
      chat,
      minimapHref,
      advisorUnderMinimap: Boolean(advisor && minimap && advisor.top >= minimap.bottom),
      chatClearOfTopLeft: Boolean(chat && topLeft && chat.top >= topLeft.bottom),
      chatGapPx: chat && topLeft ? chat.top - topLeft.bottom : null,
      loadedFonts: [...new Set(loadedFonts)],
    }
  })
}

async function hopToZone(page, zoneId, x, y, expectedZoneText) {
  // Flush save via UI save button first so latest save exists in localStorage
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(250)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py }) => {
      const raw = window.localStorage.getItem(saveKey)
      if (!raw) throw new Error(`Missing save in localStorage under ${saveKey}`)
      const env = JSON.parse(raw)
      env.slices.world.currentZoneId = zId
      env.slices.world.position = { x: px, y: py }
      if (!env.slices.world.unlockedZoneIds.includes(zId)) {
        env.slices.world.unlockedZoneIds.push(zId)
      }
      env.savedAtMs = Date.now()
      return JSON.stringify(env)
    },
    { saveKey: SAVE_KEY, zId: zoneId, px: x, py: y },
  )
  await page.evaluate(
    ({ saveKey, pendingKey, payload }) => {
      window.sessionStorage.setItem(pendingKey, payload)
      window.localStorage.setItem(saveKey, payload)
    },
    { saveKey: SAVE_KEY, pendingKey: PENDING_KEY, payload: mutated },
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  // Pass auth continue button if presented after reload
  const continueBtn = page.locator('[data-testid="auth-continue-button"], [data-testid="auth-guest-button"]')
  try {
    await continueBtn.first().waitFor({ state: 'visible', timeout: 8_000 })
    await continueBtn.first().click()
  } catch {
    // Already entered world directly
  }
  await waitForWorldReady(page, expectedZoneText)
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('Missing dist/index.html; run npm run build-only first.')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const port = await getFreePort()
  const baseUrl = `http://127.0.0.1:${port}/`
  const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: REPO_ROOT, stdio: 'pipe' },
  )

  let browser = null
  let exitCode = 0
  const pageErrors = []

  try {
    await waitForServer(baseUrl)
    browser = await chromium.launch({
      headless: true,
      ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    })
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    page.on('pageerror', (err) => pageErrors.push(String(err)))

    // Install pending guest save init script + mute audio
    await page.addInitScript(
      ({ saveKey, pendingKey }) => {
        const pending = window.sessionStorage.getItem(pendingKey)
        if (pending !== null) {
          window.localStorage.setItem(saveKey, pending)
          window.sessionStorage.removeItem(pendingKey)
        }
        try {
          const prev = JSON.parse(window.localStorage.getItem('hiep_khach_hanh.auth.settings.v1') || '{}')
          window.localStorage.setItem(
            'hiep_khach_hanh.auth.settings.v1',
            JSON.stringify({ ...prev, audioMuted: true }),
          )
        } catch {
          // ignore
        }
      },
      { saveKey: SAVE_KEY, pendingKey: PENDING_KEY },
    )

    // 1. Capture Scene 01B Character Creation with tall Vietnamese NFC accents
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    const guestBtn = page.locator('[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]')
    await guestBtn.first().waitFor({ state: 'visible', timeout: 20_000 })
    await guestBtn.first().click()

    const nameInput = page.locator('[data-testid="input-char-name"]')
    await nameInput.waitFor({ state: 'visible', timeout: 20_000 })
    await page.evaluate(() => document.fonts.ready)

    // Probe 24-character NFD Vietnamese paste (>34 UTF-16 code units) in a real browser DOM
    const nfc24 = 'Nguyễn Thế Ẩn Ức Trầm Mặ'
    const nfd24 = nfc24.normalize('NFD')
    await nameInput.fill(nfd24)
    await nameInput.blur()
    const live24Val = await nameInput.inputValue()
    if (live24Val !== nfc24) {
      throw new Error(`24-char NFD paste truncated! Expected "${nfc24}" (${nfc24.length}), got "${live24Val}" (${live24Val.length})`)
    }

    await nameInput.fill(TALL_VI_NAME_NFD)
    await nameInput.blur()
    await page.waitForTimeout(350)

    const liveInputVal = await nameInput.inputValue()
    if (liveInputVal !== TALL_VI_NAME_NFC) {
      throw new Error(`Expected NFC character name "${TALL_VI_NAME_NFC}", got "${liveInputVal}"`)
    }
    const charShot = path.join(OUT_DIR, 'live_char_creation_vi_fonts.png')
    await page.screenshot({ path: charShot })
    console.log('[SHOT]', charShot, '| inputNFC=OK | nfd24Paste=OK')

    // 2. Enter Du Tien Dao and capture live_minimap_du_tien_dao.png
    await page.locator('[data-testid="btn-confirm-character-creation"]').click()
    await waitForWorldReady(page, 'Du Tiên Đảo')
    const dtdGeom = await measureHudGeometry(page)
    const dtdShot = path.join(OUT_DIR, 'live_minimap_du_tien_dao.png')
    await page.screenshot({ path: dtdShot })
    console.log('[SHOT]', dtdShot, JSON.stringify(dtdGeom))
    if (!dtdGeom.advisorUnderMinimap || !dtdGeom.chatClearOfTopLeft) {
      throw new Error(`Du Tien Dao HUD geometry violation: ${JSON.stringify(dtdGeom)}`)
    }

    // 3. Hop to Gia Hung Tran
    await hopToZone(page, 'town_gia_hung', 2208, 1204, 'Gia Hưng Trấn')
    const ghGeom = await measureHudGeometry(page)
    const ghShot = path.join(OUT_DIR, 'live_minimap_gia_hung.png')
    await page.screenshot({ path: ghShot })
    console.log('[SHOT]', ghShot, JSON.stringify(ghGeom))

    // 4. Hop to Lac Duong Thanh
    await hopToZone(page, 'town_lac_duong', 2392, 1212, 'Lạc Dương Thành')
    const ldGeom = await measureHudGeometry(page)
    const ldShot = path.join(OUT_DIR, 'live_minimap_lac_duong.png')
    await page.screenshot({ path: ldShot })
    console.log('[SHOT]', ldShot, JSON.stringify(ldGeom))

    // 5. Hop to Hac Thuy Bien Tran (proto zone with offset coreBoxM)
    await hopToZone(page, 'town_hac_thuy', 486, 1584, 'Hắc Thủy Biên Trấn')
    const htGeom = await measureHudGeometry(page)
    const htShot = path.join(OUT_DIR, 'live_minimap_hac_thuy.png')
    await page.screenshot({ path: htShot })
    console.log('[SHOT]', htShot, JSON.stringify(htGeom))

    if (pageErrors.length > 0) {
      console.error('[PAGE_ERRORS]', pageErrors)
      exitCode = 1
    }
  } catch (err) {
    console.error('[CAPTURE_ERROR]', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    killProcessTree(preview)
    process.exit(exitCode)
  }
}

void main()
