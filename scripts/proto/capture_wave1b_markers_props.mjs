#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 1B (Branches 2 & 3):
// - Zero 7-color neon markers/rings/icons/crystals across all zones
// - Song-Ming HD-2D diegetic world props for resource nodes, portals, relays, and encounters
// - Deduplicated 10-button L-Dock (0 btn-dock-settings) and 0 right-side floating town pills
// - Physical town NPCs (npc_ma_phu, npc_tong_tieu_dau, npc_gia_hung_breakthrough_gate) + Du Tien Dao guqin & desk props
// - Intact minimap boat dots using world positions
// Serves dist/ via an in-process HTTP server bound strictly to 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave1b-markers-props')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const SAVE_KEY = 'hiep_khach_hanh.save.v1.guest'
const PENDING_KEY = '__hkh_e2e_pending_guest_save_override__'

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
}

function startStaticDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
      let filePath = path.resolve(DIST_DIR, relPath)
      if (!filePath.startsWith(DIST_DIR)) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html')
      }
      const ext = path.extname(filePath).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' })
      fs.createReadStream(filePath).pipe(res)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}/` })
    })
  })
}

async function waitForWorldReady(page, expectedZoneText) {
  await page.waitForFunction(
    (expected) => {
      const status = document.querySelector('.wuxia-status')
      const zoneEl = document.querySelector('[data-testid="hud-zone"]')
      return status?.getAttribute('data-ready') === 'true' && zoneEl?.textContent?.trim() === expected
    },
    expectedZoneText,
    { timeout: 35_000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  // Wait for arrival reform dissolve to finish and hero_mortal_auth sprite to render solidly.
  const startSim = await page.evaluate(() => Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0'))
  await page.waitForFunction(
    (t0) => {
      const sim = Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0')
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      return sim - t0 >= 2.8 && Boolean(scene?.playerRenderer?.is3dCelActive?.())
    },
    startSim,
    { timeout: 25_000 },
  ).catch(() => undefined)
  await page.waitForTimeout(800)
}

async function hopToZone(page, zoneId, x, y, expectedZoneText) {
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
  const continueBtn = page.locator('[data-testid="auth-continue-button"], [data-testid="auth-guest-button"]')
  try {
    await continueBtn.first().waitFor({ state: 'visible', timeout: 8_000 })
    await continueBtn.first().click()
  } catch {
    // Already in world directly.
  }
  await waitForWorldReady(page, expectedZoneText)
}

async function readZoneDiagnostics(page) {
  return page.evaluate(() => {
    const dockBtns = document.querySelectorAll('[data-testid="hud-m2-toolbar"] .wuxia-dock-btn').length
    const dockSettings = document.querySelectorAll('[data-testid="btn-dock-settings"]').length
    const maPhuPill = document.querySelectorAll('[data-testid="btn-world-ma-phu-service"]').length
    const escortPill = document.querySelectorAll('[data-testid="btn-world-escort-agency-service"]').length
    const boatDots = document.querySelectorAll('[data-testid="minimap-boat-dot"]').length
    const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const npcIds = (scene?.npcRenderer?.nodes || []).map((n) => n.npcId)
    return { dockBtns, dockSettings, maPhuPill, escortPill, boatDots, npcIds }
  })
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('Missing dist/index.html; run npm run build-only first.')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const { server, baseUrl } = await startStaticDistServer()
  let browser = null
  let exitCode = 0
  const pageErrors = []

  try {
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

    // Boot guest session into Du Tien Dao.
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    const guestBtn = page.locator('[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]')
    await guestBtn.first().waitFor({ state: 'visible', timeout: 20_000 })
    await guestBtn.first().click()

    const confirmBtn = page.locator('[data-testid="btn-confirm-character-creation"]')
    if ((await confirmBtn.count()) > 0 || (await confirmBtn.waitFor({ state: 'visible', timeout: 12_000 }).then(() => true).catch(() => false))) {
      await confirmBtn.click()
    }
    await waitForWorldReady(page, 'Du Tiên Đảo')

    // 1. Du Tien Dao near CamBan_WaterfallEdge (-13.4, 7.1 -> core 1592, 1460) + open 10-button L-Dock.
    await hopToZone(page, 'tieu_vien_gia_vien', 1620, 1445, 'Du Tiên Đảo')
    const dockToggle = page.locator('[data-testid="home-dock-master-toggle"]')
    await dockToggle.click({ force: true })
    await page.waitForFunction(
      () => {
        const expanded = document.querySelector('[data-testid="home-dock-master-toggle"]')?.getAttribute('aria-expanded') === 'true'
        const btns = Array.from(document.querySelectorAll('[data-testid="hud-m2-toolbar"] .wuxia-dock-btn'))
        return expanded && btns.length === 10 && btns.every((b) => Number.parseFloat(getComputedStyle(b).opacity) > 0.95)
      },
      null,
      { timeout: 10_000 },
    )
    await page.waitForTimeout(400)
    const dtdDiag = await readZoneDiagnostics(page)
    const dtdShot = path.join(OUT_DIR, 'live_du_tien_dao_clean.png')
    await page.screenshot({ path: dtdShot })
    console.log('[SHOT]', dtdShot, JSON.stringify(dtdDiag))
    if (dtdDiag.dockBtns !== 10 || dtdDiag.dockSettings !== 0) {
      throw new Error(`Expected 10 L-Dock buttons and 0 btn-dock-settings: ${JSON.stringify(dtdDiag)}`)
    }
    if (dtdDiag.boatDots < 1) {
      throw new Error(`Missing minimap-boat-dot in Du Tien Dao: ${JSON.stringify(dtdDiag)}`)
    }

    // Companion check of ThuAn_DocSach (3.75, -11.2 -> core 2311, 935) + live seated art_cam_nghe, drill_doc_sach, and 6-weapon drill_dien_vo!
    await hopToZone(page, 'tieu_vien_gia_vien', 1645, 1460, 'Du Tiên Đảo')
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setStationShowcaseState?.({ spotId: 'art_cam_nghe', phase: 'open', progress01: 1 })
    })
    await page.waitForTimeout(600)
    const camSeatedShot = path.join(OUT_DIR, 'live_du_tien_dao_cam_nghe_seated.png')
    await page.screenshot({ path: camSeatedShot })
    const camAct = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.())
    console.log('[SHOT]', camSeatedShot, 'action=', camAct)

    await hopToZone(page, 'tieu_vien_gia_vien', 2311, 920, 'Du Tiên Đảo')
    const dtdDeskShot = path.join(OUT_DIR, 'live_du_tien_dao_desk.png')
    await page.screenshot({ path: dtdDeskShot })
    console.log('[SHOT]', dtdDeskShot)
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.initData?.coordinator?.dispatchKernelCommand?.({
        moduleId: 'six_arts_homestead_v3',
        action: 'start_island_activity',
        payload: { spotId: 'drill_doc_sach' },
      })
    })
    await page.waitForTimeout(550)
    const docSeatedShot = path.join(OUT_DIR, 'live_du_tien_dao_doc_sach_seated.png')
    await page.screenshot({ path: docSeatedShot })
    const docAct = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.())
    console.log('[SHOT]', docSeatedShot, 'action=', docAct)

    // Live 6-weapon Dien Vo Truong check (`kiem` + Overhead Vo Y stamp).
    await hopToZone(page, 'tieu_vien_gia_vien', 2208, 1368, 'Du Tiên Đảo')
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.initData?.coordinator?.dispatchKernelCommand?.({
        moduleId: 'six_arts_homestead_v3',
        action: 'start_island_activity',
        payload: { spotId: 'drill_dien_vo', targetWeaponKey: 'kiem' },
      })
    })
    await page.waitForFunction(
      () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.() === 'drill_weapon_kiem',
      null,
      { timeout: 6_000 },
    ).catch(() => undefined)
    const dvShot = path.join(OUT_DIR, 'live_du_tien_dao_dien_vo_kiem.png')
    await page.screenshot({ path: dvShot })
    const dvAct = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.())
    console.log('[SHOT]', dvShot, 'action=', dvAct)
    if (dvAct !== 'drill_weapon_kiem') {
      throw new Error(`Expected drill_weapon_kiem during Dien Vo Truong drill, got: ${String(dvAct)}`)
    }

    // 2. Gia Hung Tran near Relay_Horse_Stable & npc_ma_phu (575, 1064), plus companion shot at Escort_Bureau_Hall & npc_tong_tieu_dau (3137, 1104).
    await hopToZone(page, 'town_gia_hung', 598, 1098, 'Gia Hưng Trấn')
    const ghDiag = await readZoneDiagnostics(page)
    const ghPrompt = await page.evaluate(() => document.querySelector('[data-testid="world-interact-prompt"]')?.textContent?.trim() || '')
    const ghShot = path.join(OUT_DIR, 'live_gia_hung_clean.png')
    await page.screenshot({ path: ghShot })
    console.log('[SHOT]', ghShot, JSON.stringify({ ...ghDiag, ghPrompt }))
    if (ghDiag.maPhuPill !== 0 || ghDiag.escortPill !== 0) {
      throw new Error(`Unexpected floating town service pills in Gia Hung: ${JSON.stringify(ghDiag)}`)
    }
    if (!ghPrompt.includes('Mã Phu')) {
      throw new Error(`Expected Gia Hung [E] prompt near npc_ma_phu to target Ma Phu, got: ${JSON.stringify(ghPrompt)}`)
    }
    if (ghDiag.boatDots < 1) {
      throw new Error(`Missing minimap-boat-dot in Gia Hung: ${JSON.stringify(ghDiag)}`)
    }
    if (!ghDiag.npcIds.includes('npc_ma_phu') || !ghDiag.npcIds.includes('npc_tong_tieu_dau')) {
      throw new Error(`Missing physical npc_ma_phu or npc_tong_tieu_dau in Gia Hung: ${JSON.stringify(ghDiag)}`)
    }

    await hopToZone(page, 'town_gia_hung', 3137, 1145, 'Gia Hưng Trấn')
    const ghEscortShot = path.join(OUT_DIR, 'live_gia_hung_escort.png')
    await page.screenshot({ path: ghEscortShot })
    console.log('[SHOT]', ghEscortShot)

    // 3. Wilderness diegetic props: road_so_cap_giang_nam timber stump (1196, 1454) + live [E] woodcut clip + foot_thieu_lam north mountain-gate stone pillar + road_hiem_dia relay!
    await hopToZone(page, 'road_so_cap_giang_nam', 1245, 1454, 'Quan Đạo Sơ Cấp')
    const roadDiag = await readZoneDiagnostics(page)
    const wildShot = path.join(OUT_DIR, 'live_wilderness_diegetic_props.png')
    await page.screenshot({ path: wildShot })
    console.log('[SHOT]', wildShot, JSON.stringify(roadDiag))

    await page.keyboard.press('KeyE')
    await page.waitForFunction(
      () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.() === 'woodcut',
      null,
      { timeout: 6_000 },
    ).catch(() => undefined)
    const woodcutAct = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.playerRenderer?.getHeroActiveAction?.())
    const woodcutShot = path.join(OUT_DIR, 'live_wilderness_woodcut_e.png')
    await page.screenshot({ path: woodcutShot })
    console.log('[SHOT]', woodcutShot, 'action=', woodcutAct)
    if (woodcutAct !== 'woodcut') {
      throw new Error(`Expected live [E] resource harvest to trigger woodcut clip, got: ${String(woodcutAct)}`)
    }

    await hopToZone(page, 'foot_thieu_lam', 1564, 215, 'Chân Núi Thiếu Lâm')
    const ftlShot = path.join(OUT_DIR, 'live_foot_thieu_lam_portal.png')
    await page.screenshot({ path: ftlShot })
    console.log('[SHOT]', ftlShot)

    await hopToZone(page, 'road_hiem_dia_tay_nam', 1355, 1675, 'Quan Đạo Hiểm Địa Tây Nam')
    const rhdShot = path.join(OUT_DIR, 'live_road_hiem_dia_relay.png')
    await page.screenshot({ path: rhdShot })
    console.log('[SHOT]', rhdShot)

    // 4. Hac Thuy Bien Tran (npc_ma_phu + diegetic relay stele/signpost + 0 pills + 0 neon rings) + companion Lac Duong Ma Phu shot (4085, 1298).
    await hopToZone(page, 'town_hac_thuy', 475, 1690, 'Hắc Thủy Biên Trấn')
    const htDiag = await readZoneDiagnostics(page)
    const htShot = path.join(OUT_DIR, 'live_lac_duong_hac_thuy_clean.png')
    await page.screenshot({ path: htShot })
    console.log('[SHOT]', htShot, JSON.stringify(htDiag))
    if (htDiag.maPhuPill !== 0 || htDiag.escortPill !== 0 || !htDiag.npcIds.includes('npc_ma_phu')) {
      throw new Error(`Hac Thuy check failed: ${JSON.stringify(htDiag)}`)
    }

    await hopToZone(page, 'town_lac_duong', 4095, 1265, 'Lạc Dương Thành')
    const ldDiag = await readZoneDiagnostics(page)
    const ldPrompt = await page.evaluate(() => document.querySelector('[data-testid="world-interact-prompt"]')?.textContent?.trim() || '')
    const ldShot = path.join(OUT_DIR, 'live_lac_duong_ma_phu.png')
    await page.screenshot({ path: ldShot })
    console.log('[SHOT]', ldShot, JSON.stringify({ ...ldDiag, ldPrompt }))
    if (ldDiag.maPhuPill !== 0 || ldDiag.escortPill !== 0 || !ldDiag.npcIds.includes('npc_ma_phu')) {
      throw new Error(`Lac Duong check failed: ${JSON.stringify(ldDiag)}`)
    }
    if (!ldPrompt.includes('Mã Phu')) {
      throw new Error(`Expected Lac Duong [E] prompt near npc_ma_phu to target Ma Phu, got: ${JSON.stringify(ldPrompt)}`)
    }

    if (pageErrors.length > 0) {
      console.error('[PAGE_ERRORS]', pageErrors)
      exitCode = 1
    }
  } catch (err) {
    console.error('[CAPTURE_ERROR]', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(() => r()))
    process.exit(exitCode)
  }
}

void main()
