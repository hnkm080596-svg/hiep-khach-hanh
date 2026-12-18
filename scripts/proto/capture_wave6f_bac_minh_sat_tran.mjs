#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6F: Ky Ngo #8 Bac Minh Than Cong (kn_08a -> kn_08b -> kn_08c):
// 1. live_w6f_01_kn08a_tieu_dao_stele.png - #8A Bia Da Tieu Dao Du + neutral 3-choice philosophical modal on vo_luong_son
// 2. live_w6f_02_kn08b_qi_deviation_master.png - #8B Tieu Dao An Gia (hurt pose) + cracked_qi_stone + neutral modal
// 3. live_w6f_03_kn08c_sat_tran_live_bullets.png - #8C Sat Tran Hut Khi LIVE MID-ACTION inside Thach That Bac Minh
// 4. live_w6f_04_kn08c_victory_bac_minh_unlocked.png - #8C 20s live victory modal awarding Bac Minh Than Cong
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6f-bac-minh')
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
        return sim - t0 >= 2.0 && Boolean(scene?.playerRenderer?.is3dCelActive?.())
      },
      startSim,
      { timeout: 25_000 },
    )
    .catch(() => undefined)
  await page.waitForTimeout(750)
}

async function hopToZone(page, zoneId, x, y, opts = {}) {
  const {
    timeOfDay = 'noon',
    worldTimeOfDay01 = 0.38,
    worldDayCount = 15,
    completedStepIds = [],
    storyFlags = {},
    realmId = 'grandmaster',
    wuXing = 85,
    neiLi = 65,
    equipLangBaLv1 = false,
  } = opts
  const modalOpen = await page.locator('[data-testid="ky-ngo-dialogue-modal"]').isVisible().catch(() => false)
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if (!modalOpen && (await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(220)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py, tod01, dayCount, doneSteps, flags, targetRealm, targetWuXing, targetNeiLi, withLangBa }) => {
      const raw = window.localStorage.getItem(saveKey)
      if (!raw) throw new Error(`Missing save in localStorage under ${saveKey}`)
      const env = JSON.parse(raw)
      env.slices.world.currentZoneId = zId
      env.slices.world.position = { x: px, y: py }
      if (!env.slices.world.unlockedZoneIds.includes(zId)) {
        env.slices.world.unlockedZoneIds.push(zId)
      }
      env.slices.world.storyFlags = {
        ...(env.slices.world.storyFlags || {}),
        ...flags,
      }
      if (env.slices.clock) {
        env.slices.clock.worldTimeOfDay01 = tod01
        env.slices.clock.worldDayCount = dayCount
      }
      if (targetRealm) {
        env.slices.player.realmId = targetRealm
        if (env.slices.unitStatsV3) {
          env.slices.unitStatsV3.realmId = targetRealm
          if (env.slices.unitStatsV3.layer0BaseStats) {
            if (typeof targetWuXing === 'number') env.slices.unitStatsV3.layer0BaseStats.wuXing = targetWuXing
            if (typeof targetNeiLi === 'number') env.slices.unitStatsV3.layer0BaseStats.neiLi = targetNeiLi
          }
        }
      }
      if (env.slices.xinfaV3) {
        const xf = env.slices.xinfaV3
        xf.ownedScrollIds = (xf.ownedScrollIds || []).filter((id) => id !== 'giang_ho_bac_minh_than_cong')
        if (withLangBa) {
          if (!xf.ownedScrollIds.includes('giang_ho_lang_ba_vi_bo')) {
            xf.ownedScrollIds.push('giang_ho_lang_ba_vi_bo')
          }
          xf.scrollGraphsById = xf.scrollGraphsById || {}
          xf.scrollGraphsById.giang_ho_lang_ba_vi_bo = {
            nodeLevels: { ghlbvb_root: 1, ghlbvb_skill: 1 },
            netPaidInsight: 100,
            netPaidCombatExp: 0,
            spellJingjieLevels: {},
          }
          xf.learnedSkillIds = xf.learnedSkillIds || []
          if (!xf.learnedSkillIds.includes('skill_gh_lang_ba_vi_bo')) {
            xf.learnedSkillIds.push('skill_gh_lang_ba_vi_bo')
          }
          xf.equippedSkillLoadout = xf.equippedSkillLoadout || { slot1: 'skill_basic_quyen_phap', slot2: null, slot3: null, slot4: null, slotQ: null }
          xf.equippedSkillLoadout.slot3 = 'skill_gh_lang_ba_vi_bo'
        }
      }
      if (env.slices.combat) {
        env.slices.combat.lastHpRatio = 1
        env.slices.combat.lastMpRatio = 1
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
        env.slices.wuxiaContent.kyNgoV1.nextRollEligibleAtMs = Date.now() + 99_999_999
        env.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds = (
          env.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds || []
        ).filter((id) => id !== 'giang_ho_bac_minh_than_cong')
        if (Array.isArray(doneSteps) && doneSteps.length > 0) {
          const merged = new Set(env.slices.wuxiaContent.kyNgoV1.completedStepIds || [])
          for (const s of doneSteps) merged.add(s)
          env.slices.wuxiaContent.kyNgoV1.completedStepIds = [...merged]
        }
      }
      env.savedAtMs = Date.now()
      return JSON.stringify(env)
    },
    {
      saveKey: SAVE_KEY,
      zId: zoneId,
      px: x,
      py: y,
      tod01: worldTimeOfDay01,
      dayCount: worldDayCount,
      doneSteps: completedStepIds,
      flags: storyFlags,
      targetRealm: realmId,
      targetWuXing: wuXing,
      targetNeiLi: neiLi,
      withLangBa: equipLangBaLv1,
    },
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
  await waitForWorldReady(page)
  await page.evaluate(
    (tod) => {
      window.__HKH_DEBUG__?.setEnvironmentMode?.({ timeOfDay: tod, weather: 'clear' })
    },
    timeOfDay,
  )
  await page.waitForTimeout(750)
}

async function setCameraOrbit(page, yawDeg, elevDeg, distM) {
  await page.evaluate(
    ({ y, e, d }) => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      scene?.setCameraOrbitOverride?.(y, e, d)
    },
    { y: yawDeg, e: elevDeg, d: distM },
  )
  await page.waitForTimeout(550)
}

async function assertZeroSpoilerDialogueChoices(page, label) {
  const audit = await page.evaluate(() => {
    const tags = document.querySelectorAll('.ky-ngo-choice-btn__tag').length
    const lethal = document.querySelectorAll('.ky-ngo-choice-btn--lethal').length
    const altruistic = document.querySelectorAll('.ky-ngo-choice-btn--altruistic').length
    const titleText = document.querySelector('.ky-ngo-modal__title')?.textContent?.trim() || ''
    const narrativeText = document.querySelector('[data-testid="ky-ngo-narrative"]')?.textContent?.trim() || ''
    const choiceBtns = [...document.querySelectorAll('[data-testid^="ky-ngo-choice-"]')].map((el) => ({
      testId: el.getAttribute('data-testid'),
      text: el.textContent?.trim() || '',
    }))
    return { tags, lethal, altruistic, titleText, narrativeText, choiceBtns }
  })
  const combined = [audit.titleText, audit.narrativeText, ...audit.choiceBtns.map((b) => b.text)].join(' ')
  if (audit.tags > 0 || audit.lethal > 0 || audit.altruistic > 0) {
    throw new Error(`Zero-spoiler class/tag violation on ${label}: ${JSON.stringify(audit)}`)
  }
  if (/\d/.test(combined)) {
    throw new Error(`Numeric threshold spoiler detected on ${label}: ${combined}`)
  }
  if (/B\u1eafc Minh|L\u0103ng Ba/i.test(combined)) {
    throw new Error(`Forbidden premature manual spoiler detected on ${label}: ${combined}`)
  }
  return audit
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
          // ignore storage errors
        }
      },
      { saveKey: SAVE_KEY, pendingKey: PENDING_KEY },
    )

    // Boot guest session into world.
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

    const unlockedFlags = { unlocked_vo_luong_son: true, ky_ngo_7b_opened_cavern: true }

    // Shot 1: #8A Bia Da Tieu Dao Du + neutral 3-choice philosophical modal on vo_luong_son!
    // Stand South-East on verified unobstructed East promenade (3645, 1780) clear of Creek_East_Of_Bridge so the full dark jade-ink tieu_dao_stele (3486, 1677) + swirling mist wisps sit cleanly ABOVE the modal!
    await hopToZone(page, 'vo_luong_son', 3645, 1780, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.36,
      storyFlags: unlockedFlags,
    })
    const spawned8a = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_08a', 'vo_luong_son') ?? null,
    )
    if (!spawned8a) throw new Error('forceSpawnAtCanonical(kn_08a, vo_luong_son) returned null')
    await setCameraOrbit(page, 22, 22.0, 21.5)
    await page.waitForTimeout(1100)
    const opened8a = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened8a) throw new Error('openModal() for kn_08a returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(350)
    const kn08aAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_08a')
    const shot1 = path.join(OUT_DIR, 'live_w6f_01_kn08a_tieu_dao_stele.png')
    await page.screenshot({ path: shot1 })
    if (process.argv.includes('--shot1-only')) {
      console.log(JSON.stringify({ ok: true, shot1, kn08a: { stepId: spawned8a.stepId, zeroSpoilerAudit: kn08aAudit }, pageErrors }, null, 2))
      return
    }
    // Live-verify #8A correct contemplation choice resolves cleanly!
    await page.locator('[data-testid="ky-ngo-choice-kn_08a_contemplate_void"]').click()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForTimeout(300)

    // Shot 2: #8B Tieu Dao An Gia (hurt pose) + cracked_qi_stone + neutral zero-spoiler modal on vo_luong_son!
    // Stand South-East of kn_08b (1886, 2025) on open unobstructed lakeside meadow so wounded NPC + cracked stone sit cleanly ABOVE the modal!
    await hopToZone(page, 'vo_luong_son', 1938, 2096, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.36,
      completedStepIds: ['kn_08a'],
      storyFlags: unlockedFlags,
    })
    const spawned8b = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_08b', 'vo_luong_son') ?? null,
    )
    if (!spawned8b) throw new Error('forceSpawnAtCanonical(kn_08b, vo_luong_son) returned null')
    await setCameraOrbit(page, -14, 22.5, 22.0)
    await page.waitForTimeout(1200)
    const opened8b = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened8b) throw new Error('openModal() for kn_08b returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(350)
    const kn08bAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_08b')
    const shot2 = path.join(OUT_DIR, 'live_w6f_02_kn08b_qi_deviation_master.png')
    await page.screenshot({ path: shot2 })
    // Live-verify #8B save choice resolves cleanly (neiLi = 65 >= 55)!
    await page.locator('[data-testid="ky-ngo-choice-kn_08b_reverse_channel_qi"]').click()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForTimeout(300)

    // Shot 3 & 4: #8C Sat Tran Hut Khi LIVE MID-ACTION + 20s Victory awarding Bac Minh Than Cong!
    await hopToZone(page, 'dong_phu_vo_luong_son', 1932, 656, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.4,
      completedStepIds: ['kn_07a', 'kn_07b', 'kn_07c', 'kn_08a', 'kn_08b'],
      storyFlags: { ...unlockedFlags, ky_ngo_8b_inner_cipher: true },
      wuXing: 88,
      neiLi: 65,
      equipLangBaLv1: true,
    })
    await setCameraOrbit(page, 0, 31.0, 29.5)

    // Toggle Lv1 Lang Ba Vi Bo ON via real keyboard Space press!
    await page.keyboard.press('Space')
    await page.waitForTimeout(450)

    const spawned8c = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_08c', 'dong_phu_vo_luong_son') ?? null,
    )
    if (!spawned8c) throw new Error('forceSpawnAtCanonical(kn_08c, dong_phu_vo_luong_son) returned null')
    await page.waitForTimeout(700)
    const opened8c = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened8c) throw new Error('openModal() for kn_08c returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(350)
    const kn08cAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_08c')

    // Trigger live 20s Sat Tran Hut Khi!
    await page.locator('[data-testid="ky-ngo-choice-kn_08c_trigger_sat_tran"]').click()
    await page.locator('[data-testid="sat-tran-countdown-pill"]').waitFor({ state: 'visible', timeout: 12_000 })

    // Wait until peak 3-stream overlap (~16.95s remaining => elapsed ~3.05s: Beam 2 peak discharge + Ring 2 sweeping outward across 64-Hexagram floor + spiral bolts live!)
    await page.waitForFunction(
      () => {
        const txt = document.querySelector('[data-testid="sat-tran-countdown-label"]')?.textContent || ''
        const m = txt.match(/(\d+(?:\.\d+)?)s/)
        return Boolean(m && Number(m[1]) <= 16.96)
      },
      null,
      { timeout: 45_000 },
    )
    const midPillLabel = (
      await page.locator('[data-testid="sat-tran-countdown-label"]').textContent()
    )?.trim() || ''
    if (/L\u0103ng Ba|Th\u00e2n Ph\u00e1p|Space|B\u1eafc Minh/i.test(midPillLabel)) {
      throw new Error(`Spoiler found in SatTranCountdownPill: ${midPillLabel}`)
    }
    const shot3 = path.join(OUT_DIR, 'live_w6f_03_kn08c_sat_tran_live_bullets.png')
    await page.screenshot({ path: shot3 })

    // Wait for full 20.0s live real-time survival victory & modal awarding Bac Minh Than Cong (generous timeout for SwiftShader)!
    await page.locator('[data-testid="ky-ngo-awarded-scroll"]').waitFor({ state: 'visible', timeout: 220_000 })
    // Skip typewriter so full celebratory Vietnamese outcome text is 100% rendered in Shot 4.
    await page.locator('[data-testid="ky-ngo-narrative"]').click().catch(() => undefined)
    await page.waitForTimeout(350)
    const awardedScrollText = (
      await page.locator('[data-testid="ky-ngo-awarded-scroll"]').textContent()
    )?.trim() || ''
    const victoryNarrativeText = (
      await page.locator('[data-testid="ky-ngo-narrative"]').textContent()
    )?.trim() || ''
    if (!awardedScrollText.includes('B\u1eafc Minh') && !victoryNarrativeText.includes('B\u1eafc Minh Th\u1ea7n C\u00f4ng')) {
      throw new Error(`Expected Bac Minh Than Cong award on victory, got scroll="${awardedScrollText}"`)
    }
    const shot4 = path.join(OUT_DIR, 'live_w6f_04_kn08c_victory_bac_minh_unlocked.png')
    await page.screenshot({ path: shot4 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          kn08a: { stepId: spawned8a.stepId, zeroSpoilerAudit: kn08aAudit },
          kn08b: { stepId: spawned8b.stepId, zeroSpoilerAudit: kn08bAudit },
          kn08c: {
            stepId: spawned8c.stepId,
            zeroSpoilerAudit: kn08cAudit,
            midPillLabel,
            awardedScrollText,
          },
          pageErrors,
          shots: [shot1, shot2, shot3, shot4],
        },
        null,
        2,
      ),
    )

    if (pageErrors.length > 0) {
      throw new Error(`Captured ${pageErrors.length} page errors:\n${pageErrors.join('\n')}`)
    }
  } catch (err) {
    console.error('[capture_wave6f_bac_minh_sat_tran] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
