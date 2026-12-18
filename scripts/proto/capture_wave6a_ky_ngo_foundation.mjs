#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6A Ky Ngo Foundations:
// 1. live_w6a_01_transient_npc_and_toast.png - active transient Ky Ngo Rig2D NPC + prop + ambient toast
// 2. live_w6a_02_dialogue_modal.png - unified KyNgoDialogueModal.vue with VI typography, choices, close-warning badge
// 3. live_w6a_03_hero_kneel_pray.png - Hero playing newly packed kneel_pray (QT24_U / QT25_U) clip in 3D
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6a-ky-ngo')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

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

async function waitForWorldReady(page) {
  await page.waitForFunction(
    () => {
      const status = document.querySelector('.wuxia-status')
      return status?.getAttribute('data-ready') === 'true' && Boolean(window.__HKH_KY_NGO_TEST__)
    },
    null,
    { timeout: 35_000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const startSim = await page.evaluate(() =>
    Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0'),
  )
  await page
    .waitForFunction(
      (t0) => {
        const sim = Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0')
        const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        return sim - t0 >= 2.8 && Boolean(scene?.playerRenderer?.is3dCelActive?.())
      },
      startSim,
      { timeout: 25_000 },
    )
    .catch(() => undefined)
  await page.waitForTimeout(900)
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

    await page.addInitScript(() => {
      try {
        const prev = JSON.parse(window.localStorage.getItem('hiep_khach_hanh.auth.settings.v1') || '{}')
        window.localStorage.setItem(
          'hiep_khach_hanh.auth.settings.v1',
          JSON.stringify({ ...prev, audioMuted: true }),
        )
      } catch {
        // ignore storage errors
      }
    })

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    const guestBtn = page.locator('[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]')
    await guestBtn.first().waitFor({ state: 'visible', timeout: 20_000 })
    await guestBtn.first().click()

    const confirmBtn = page.locator('[data-testid="btn-confirm-character-creation"]')
    if (
      (await confirmBtn.count()) > 0 ||
      (await confirmBtn
        .waitFor({ state: 'visible', timeout: 12_000 })
        .then(() => true)
        .catch(() => false))
    ) {
      await confirmBtn.click()
    }
    await waitForWorldReady(page)

    // Ensure daylight clear weather for clean visual inspection.
    await page.evaluate(() => {
      window.__HKH_DEBUG__?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
    })
    await page.waitForTimeout(450)

    // 1. Force-spawn Ky Ngo step kn_08b near Hero -> transient 3D Rig2D NPC + prop + ambient toast.
    const spawned = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.forceSpawnNearHero('kn_08b') ?? null)
    if (!spawned) throw new Error('forceSpawnNearHero(kn_08b) returned null')
    await page.locator('[data-testid="ky-ngo-ambient-toast"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.waitForTimeout(1400)
    const shot1 = path.join(OUT_DIR, 'live_w6a_01_transient_npc_and_toast.png')
    await page.screenshot({ path: shot1 })

    // 2. Open unified KyNgoDialogueModal -> verify VI typography, choices, close-warning badge, hotkey block, and Escape leave confirm.
    const opened = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened) throw new Error('openModal() returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-close-warning-badge"]').waitFor({ state: 'visible', timeout: 5_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(400)

    // Verify global hotkeys (e.g. KeyC) stay blocked while KyNgoDialogueModal is open.
    await page.keyboard.press('KeyC')
    await page.waitForTimeout(150)
    const modalStillVisible = await page.locator('[data-testid="ky-ngo-dialogue-modal"]').isVisible()
    if (!modalStillVisible) throw new Error('KyNgoDialogueModal closed unexpectedly on KeyC')

    const shot2 = path.join(OUT_DIR, 'live_w6a_02_dialogue_modal.png')
    await page.screenshot({ path: shot2 })

    // Verify Escape triggers mandatory close-confirmation overlay, then confirm leave to consume spawn.
    await page.keyboard.press('Escape')
    await page.locator('[data-testid="ky-ngo-leave-confirm"]').waitFor({ state: 'visible', timeout: 5_000 })
    await page.locator('[data-testid="btn-ky-ngo-confirm-leave"]').click()
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(450)
    const afterAbort = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.getState()?.activeSpawn ?? null)
    if (afterAbort !== null) {
      throw new Error(`Expected activeSpawn to be consumed after leave confirm, got ${JSON.stringify(afterAbort)}`)
    }

    // 3. Trigger newly packed kneel_pray (QT24_U/QT25_U, 1.6s one-shot) and wait 1950ms to verify final kneeling pose holds without looping upright.
    const clipOk = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.triggerHeroClip('kneel_pray', 5.0) ?? false)
    if (!clipOk) throw new Error('triggerHeroClip(kneel_pray) returned false')
    await page.waitForTimeout(1950)
    const heroClipDiag = await page.evaluate(() => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      return scene?.playerRenderer?.getHeroActiveAction?.() ?? null
    })
    const shot3 = path.join(OUT_DIR, 'live_w6a_03_hero_kneel_pray.png')
    await page.screenshot({ path: shot3 })

    // 4. Trigger newly packed drink_wine (QT21_L/R, 10f @ 3 FPS) and visually verify.
    const drinkOk = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.triggerHeroClip('drink_wine', 4.5) ?? false)
    if (!drinkOk) throw new Error('triggerHeroClip(drink_wine) returned false')
    await page.waitForTimeout(1400)
    const drinkClipDiag = await page.evaluate(() => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      return scene?.playerRenderer?.getHeroActiveAction?.() ?? null
    })
    const shot4 = path.join(OUT_DIR, 'live_w6a_04_hero_drink_wine.png')
    await page.screenshot({ path: shot4 })

    // 5. Trigger scripted defeat bypassing Quy Tuc Phuc Sinh -> verify lore-accurate defeat reason on WorldPlayerDefeatDock.
    const defeatedOk = await page.evaluate(
      () =>
        window.__HKH_KY_NGO_TEST__?.triggerScriptedDefeat(
          'kn_01_venom_trap',
          'kyNgo.defeatReasons.venomBacklash',
        ) ?? false,
    )
    if (!defeatedOk) throw new Error('triggerScriptedDefeat returned false')
    const reasonEl = page.locator('[data-testid="world-player-defeat-reason"]')
    await reasonEl.waitFor({ state: 'visible', timeout: 10_000 })
    const defeatReasonText = (await reasonEl.textContent())?.trim() ?? ''
    if (!defeatReasonText || defeatReasonText.includes('kyNgo.defeatReasons')) {
      throw new Error(`Unexpected scripted defeat reason text: ${defeatReasonText}`)
    }
    await page.waitForTimeout(1400)
    const defeatClipDiag = await page.evaluate(() => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      return scene?.playerRenderer?.getHeroActiveAction?.() ?? null
    })
    const shot5 = path.join(OUT_DIR, 'live_w6a_05_scripted_defeat_dock.png')
    await page.screenshot({ path: shot5 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          spawnedStepId: spawned.stepId,
          spawnedZoneId: spawned.zoneId,
          heroClipDiag,
          drinkClipDiag,
          defeatClipDiag,
          defeatReasonText,
          pageErrors,
          screenshots: [shot1, shot2, shot3, shot4, shot5],
        },
        null,
        2,
      ),
    )
    if (pageErrors.length > 0) {
      exitCode = 1
    }
  } catch (err) {
    console.error('Wave 6A capture failed:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close()
    await new Promise((resolve) => server.close(resolve))
    process.exit(exitCode)
  }
}

void main()
