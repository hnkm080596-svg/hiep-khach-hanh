#!/usr/bin/env node
// Deterministic 16 FPS live WebGL2 capture for v8:
// - All 6 Origin Basic Martial Skills ("tha an tung chu" seal-drop) on 1.55m Pham Nhan hero
// - Live night courtyard, 2.0x attack-speed rapid-fire, and 5-hit repeat-pulse anti-blink proofs
// - Scene 01B Pham Nhan showcase, Du Tien Dao 2D life-arts, 2-layer horse riding + manual toggle,
//   rain umbrella, night red lantern, [Space] agile afterimages, [Q] parry FK, and die collapse.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const BASE_URL = process.env.VOY_CAPTURE_URL || 'http://127.0.0.1:4173/'
const ARTIFACT_ROOT = process.env.VOY_ARTIFACT_DIR || path.join(REPO_ROOT, 'tmp', 'voy_v8')
const OUT_ROOT = path.join(ARTIFACT_ROOT, 'scratch', 'basic6_v8', 'raw')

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
            // ignore frame callback errors during harness teardown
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
  if (await confirmBtn.isVisible().catch(() => false)) {
    await page.waitForTimeout(450)
    await page.screenshot({ path: path.join(OUT_ROOT, 'scene01b_pham_nhan.png') })
    console.log('[CAPTURED] scene01b_pham_nhan.png')
    await confirmBtn.click()
  }
  await page.locator('.wuxia-status[data-ready="true"]').waitFor({ state: 'attached', timeout: 45_000 })
  const offlineBtn = page.locator('[data-testid="btn-close-offline-report"], [data-testid="btn-confirm-offline-report"]')
  if ((await offlineBtn.count()) > 0 && await offlineBtn.first().isVisible().catch(() => false)) {
    await offlineBtn.first().click()
  }
}

async function patchHeroSnapshot(page, patchObj) {
  await page.evaluate((patch) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    if (!coord || typeof coord.stepFrame !== 'function') return
    if (!coord.__origStepFrame) coord.__origStepFrame = coord.stepFrame.bind(coord)
    if (!patch) {
      coord.stepFrame = coord.__origStepFrame
      delete coord.__origStepFrame
      return
    }
    coord.stepFrame = (deltaMs) => {
      const snap = coord.__origStepFrame(deltaMs)
      return {
        ...snap,
        isInCombat: patch.inCombat !== undefined ? patch.inCombat : snap.isInCombat,
        isResting: patch.isResting !== undefined ? patch.isResting : snap.isResting,
        player: { ...snap.player, ...patch },
      }
    }
  }, patchObj)
}

async function captureStillHero(page, name, cropBox) {
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
  })
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT_ROOT, `${name}.png`), clip: cropBox, animations: 'allow' })
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[CAPTURED STILL] ${name}.png`)
}

async function captureHeroMotionClip(page, name, totalFrames, cropBox, stepMs = 31) {
  const dir = path.join(OUT_ROOT, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(4, 30)
  })
  for (let k = 0; k < totalFrames; k += 1) {
    if (k > 0) await page.evaluate((ms) => window.__STEP_EXACT__(2, ms), stepMs)
    await page.screenshot({
      path: path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`),
      type: 'jpeg',
      quality: 92,
      clip: cropBox,
      animations: 'allow',
    })
  }
  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[CAPTURED MOTION] ${name} (${totalFrames}f)`)
}

async function captureClip(page, name, totalFrames, cropBox, triggerAtFrames, skillBtnSelector, stepMs = 31) {
  const dir = path.join(OUT_ROOT, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const triggerSet = new Set(Array.isArray(triggerAtFrames) ? triggerAtFrames : [triggerAtFrames])

  // Visually hide F9 tuner while keeping DOM buttons clickable.
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(14, 36)
  })

  for (let k = 0; k < totalFrames; k += 1) {
    if (triggerSet.has(k)) {
      await page.locator(skillBtnSelector).click()
      await page.waitForTimeout(25)
      // Step 1 short tick (12ms) so WebGL paints Frame 0 of the newly spawned stamp immediately.
      await page.evaluate(() => window.__STEP_EXACT__(1, 12))
    } else if (k > 0) {
      await page.evaluate((ms) => window.__STEP_EXACT__(2, ms), stepMs)
    }
    const framePath = path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`)
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 92, clip: cropBox, animations: 'allow' })
  }

  await page.evaluate(() => {
    window.__STEP_EXACT__(24, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[CAPTURED] ${name} (${totalFrames} frames @ ${Math.round(1000 / (stepMs * 2))} FPS)`)
}

async function preloadAllBasicStamps(page) {
  const basicSkills = [
    'skill_basic_quyen_phap',
    'skill_basic_dao_phap',
    'skill_basic_con_phap',
    'skill_basic_kiem_phap',
    'skill_basic_am_khi',
    'skill_basic_tieu_phap',
  ]
  await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').click()
  await page.waitForTimeout(250)
  for (const id of basicSkills) {
    await page.locator(`[data-testid="live-tuner-skill-${id}"]`).click()
    await page.waitForTimeout(620)
  }
  await page.waitForTimeout(1200)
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
    await page.locator('[data-testid="live-tuner-aura-off"]').click()
    await page.waitForTimeout(1600)

    const computeCropBox = async (offX, offY) => {
      return page.evaluate(({ dx, dy }) => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        const f = s?.projectCoreToCanvasFraction?.(s.lastSnapshot.player.x, s.lastSnapshot.player.y) ?? { nx: 0.5, ny: 0.58 }
        const cx = Math.round(f.nx * 1600)
        const fy = Math.round(f.ny * 900)
        return {
          x: Math.max(0, Math.min(1600 - 640, cx + dx)),
          y: Math.max(0, Math.min(900 - 400, fy + dy)),
          width: 640,
          height: 400,
        }
      }, { dx: offX, dy: offY })
    }

    // Du Tien Dao 2D Life-Arts captures at their real island station coordinates (proving zero 3D Guqin / Reading desk / 3D rod overlap).
    const getIslandSpotPos = async (spotId) => {
      return page.evaluate((id) => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        const sp = s?.activeZoneDef?.islandSpots?.find((item) => item.spotId === id)
        return sp ? { x: sp.position.x, y: sp.position.y } : null
      }, spotId)
    }

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 22, 20.5)
    })

    const guqinPos = await getIslandSpotPos('art_cam_nghe')
    await patchHeroSnapshot(page, { ...(guqinPos ?? {}), activeAnimClip: 'art_cam_nghe', pose: 'idle', facing: 'east', aimAngleRad: 0, inCombat: false, isResting: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'dtd_guqin_2d', await computeCropBox(-320, -250))

    const readPos = await getIslandSpotPos('drill_doc_sach')
    await patchHeroSnapshot(page, { ...(readPos ?? {}), activeAnimClip: 'drill_doc_sach', pose: 'idle', facing: 'south', aimAngleRad: Math.PI * 0.5, inCombat: false, isResting: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'dtd_reading_2d', await computeCropBox(-320, -250))

    const fishPos = await getIslandSpotPos('art_cau_ca')
    await patchHeroSnapshot(page, { ...(fishPos ?? {}), activeAnimClip: 'art_cau_ca_won', pose: 'idle', facing: 'east', aimAngleRad: 0, inCombat: false, isResting: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'dtd_fishing_2d', await computeCropBox(-240, -250))

    const restPos = await getIslandSpotPos('drill_noi_cong_rest')
    await patchHeroSnapshot(page, { ...(restPos ?? {}), isResting: true, pose: 'rest', facing: 'south', aimAngleRad: Math.PI * 0.5, inCombat: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'dtd_rest_2d', await computeCropBox(-320, -250))
    await patchHeroSnapshot(page, null)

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
    await page.waitForTimeout(2600)

    await page.locator('[data-testid="live-tuner-aura-off"]').click()
    await page.locator('[data-testid="live-tuner-skill-section"]').scrollIntoViewIfNeeded()

    // Warm up fx-manifest.json and all Basic-6 calligraphy + combat WebP sheets before stepping manual frames.
    await preloadAllBasicStamps(page)

    const captureTier = async (distM, offX, offY, clips) => {
      await page.evaluate((d) => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        s?.setCameraOrbitOverride?.(0, 24, d)
      }, distM)
      await page.waitForTimeout(450)
      const cropBox = await computeCropBox(offX, offY)
      console.log(`CROP_${distM}`, JSON.stringify(cropBox))
      for (const [name, selector] of clips) {
        await captureClip(page, name, 15, cropBox, 1, selector)
        await page.waitForTimeout(850)
      }
    }

    await captureTier(20.5, -175, -335, [
      ['quyen', '[data-testid="live-tuner-skill-skill_basic_quyen_phap"]'],
      ['dao', '[data-testid="live-tuner-skill-skill_basic_dao_phap"]'],
      ['con', '[data-testid="live-tuner-skill-skill_basic_con_phap"]'],
      ['kiem', '[data-testid="live-tuner-skill-skill_basic_kiem_phap"]'],
    ])

    await captureTier(27.5, -110, -295, [
      ['am', '[data-testid="live-tuner-skill-skill_basic_am_khi"]'],
    ])

    await captureTier(28.5, -320, -255, [
      ['cam', '[data-testid="live-tuner-skill-skill_basic_tieu_phap"]'],
    ])

    // Stress proof 1: Live WebGL2 night courtyard visibility check (f0..f2 backdrop + letter reveal on dark stone).
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 24, 20.5)
    })
    await page.waitForTimeout(550)
    const nightCrop = await computeCropBox(-175, -335)
    await captureClip(page, 'quyen_night', 15, nightCrop, 1, '[data-testid="live-tuner-skill-skill_basic_quyen_phap"]')
    await page.waitForTimeout(750)
    await captureClip(page, 'am_night', 15, nightCrop, 1, '[data-testid="live-tuner-skill-skill_basic_am_khi"]')
    await page.waitForTimeout(750)

    // Restore sunlit noon for haste 2.0x and repeat-pulse anti-blink proofs.
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 24, 20.5)
    })
    await page.waitForTimeout(550)
    const noonCrop = await computeCropBox(-175, -335)

    // Stress proof 2: 2.0x attackSpeed haste via real coordinator.stepFrame snapshot flow (ttlSec = 0.375s < 0.39s Quyen cadence).
    const hastePatched = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      if (!coord || typeof coord.stepFrame !== 'function') return false
      if (!coord.__origStepFrame) {
        coord.__origStepFrame = coord.stepFrame.bind(coord)
        coord.stepFrame = (deltaMs) => {
          const snap = coord.__origStepFrame(deltaMs)
          return { ...snap, player: { ...snap.player, attackSpeed: 2.0 } }
        }
      }
      return true
    })
    if (!hastePatched) throw new Error('Failed to hook coordinator.stepFrame for 2.0x attackSpeed proof')
    await captureClip(
      page,
      'quyen_haste2x',
      25,
      noonCrop,
      [1, 13],
      '[data-testid="live-tuner-skill-skill_basic_quyen_phap"]',
      16,
    )
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      if (coord && coord.__origStepFrame) {
        coord.stepFrame = coord.__origStepFrame
        delete coord.__origStepFrame
      }
    })
    await page.waitForTimeout(750)

    // Stress proof 3: 5-hit repeat-pulse skill (Bao Vu Le Hoa Cham, 80ms pulse cadence) must NOT reset overhead Am stamp.
    await page.locator('[data-testid="live-tuner-skill-tab-giang_ho"]').click()
    await page.waitForTimeout(250)
    await captureClip(
      page,
      'baovu_pulse_check',
      15,
      noonCrop,
      1,
      '[data-testid="live-tuner-skill-skill_gh_bao_vu_le_hoa_cham"]',
    )

    // Pham Nhan Hero in-world showcase captures: [Space] agile afterimages, 2-layer horse + toggle, rain umbrella, night lantern, parry FK, die collapse.
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').click()
    await page.waitForTimeout(250)
    await captureClip(
      page,
      'hero_agile_langba',
      14,
      noonCrop,
      1,
      '[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]',
    )
    await page.waitForTimeout(600)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setCameraOrbitOverride?.(0, 22, 21.5)
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setHeroMountToggleEnabled?.(true)
    })
    await page.waitForTimeout(450)
    const heroCloseCrop = await computeCropBox(-320, -305)

    // 2-Layer Horse Riding: South (horse in front), East gallop (rider in front), North (rider back in front), Manual Toggle OFF.
    await patchHeroSnapshot(page, { mountTier: 2, facing: 'south', aimAngleRad: Math.PI * 0.5, isMoving: false, pose: 'idle', inCombat: false })
    await page.waitForTimeout(450)
    await captureStillHero(page, 'hero_horse_south', heroCloseCrop)

    await patchHeroSnapshot(page, { mountTier: 2, facing: 'east', aimAngleRad: 0, isMoving: true, pose: 'run', inCombat: false })
    await captureHeroMotionClip(page, 'hero_horse_gallop', 12, heroCloseCrop, 31)

    await patchHeroSnapshot(page, { mountTier: 2, facing: 'north', aimAngleRad: -Math.PI * 0.5, isMoving: false, pose: 'idle', inCombat: false })
    await page.waitForTimeout(450)
    await captureStillHero(page, 'hero_horse_north', heroCloseCrop)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setHeroMountToggleEnabled?.(false)
    })
    await patchHeroSnapshot(page, { mountTier: 2, facing: 'south', aimAngleRad: Math.PI * 0.5, isMoving: false, pose: 'idle', inCombat: false })
    await page.waitForTimeout(450)
    await captureStillHero(page, 'hero_horse_toggled_off', heroCloseCrop)

    // Rain Umbrella (QT215) & Night Red Lantern (QT96) out-of-combat on foot.
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'rain' })
    })
    await patchHeroSnapshot(page, { mountTier: 0, facing: 'east', aimAngleRad: 0, isMoving: true, pose: 'walk', inCombat: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'hero_rain_umbrella', heroCloseCrop)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'clear' })
    })
    await patchHeroSnapshot(page, { mountTier: 0, facing: 'east', aimAngleRad: 0, isMoving: true, pose: 'walk', inCombat: false })
    await page.waitForTimeout(550)
    await captureStillHero(page, 'hero_night_lantern', heroCloseCrop)

    // [Q] Parry FK & Real Die collapse (QT178 reversed).
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
    })
    await patchHeroSnapshot(page, { activeAnimClip: 'parry_sword', facing: 'east', aimAngleRad: 0, isMoving: false, pose: 'attack', inCombat: true })
    await page.waitForTimeout(450)
    await captureStillHero(page, 'hero_parry_fk', heroCloseCrop)

    await patchHeroSnapshot(page, { alive: false, pose: 'die', facing: 'east', aimAngleRad: 0, isMoving: false, inCombat: false })
    await captureHeroMotionClip(page, 'hero_die_collapse', 12, heroCloseCrop, 42)
    await patchHeroSnapshot(page, null)

    console.log('ALL6_VOY_CAPTURE_OK errors=' + JSON.stringify(runtimeErrors))
    if (runtimeErrors.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
