#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6G:
// Dao Hiep Khach (dao_hiep_khach) + Grand Ky Ngo #9 Thai Huyen Kinh (kn_09a..kn_09d):
// 1. live_w6g_01_dao_hiep_khach_pier_banquet.png - 18C Establishing Panorama of South Pier, boat, stairs, Dien Lap Bat
// 2. live_w6g_02_dao_hiep_khach_stone_wall_summit.png - 18C Establishing Panorama of North Summit + dhk_thai_huyen_wall.glb
// 3. live_w6g_03_kn09c_libai_24_verses_modal.png - Bespoke LiBaiStoneWallModal with all 24 verses + 2 neutral choices
// 4. live_w6g_04_kn09d_boss_duel_live.png - #9D LIVE 2-phase Huyen Anh Thach Bich Boss Duel on North Summit
// 5. live_w6g_05_kn09d_thai_huyen_unlocked.png - #9D live victory modal awarding Thai Huyen Kinh
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6g-thai-huyen')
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
  await page.waitForTimeout(800)
}

async function hopToZone(page, zoneId, x, y, opts = {}) {
  const {
    timeOfDay = 'dusk',
    weather = 'overcast',
    worldTimeOfDay01 = 0.62,
    worldDayCount = 18,
    completedStepIds = [],
    storyFlags = {},
    realmId = 'postnatal',
    wuXing = 9,
    fuYuan = 52,
    equipBossFighter = false,
  } = opts

  const modalOpen = await page
    .locator('[data-testid="ky-ngo-dialogue-modal"], [data-testid="li-bai-stone-wall-modal"]')
    .first()
    .isVisible()
    .catch(() => false)
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if (!modalOpen && (await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(220)
  }

  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py, tod01, dayCount, doneSteps, flags, targetRealm, targetWuXing, targetFuYuan, withFighter }) => {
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
      env.slices.player.realmId = targetRealm
      if (env.slices.unitStatsV3) {
        env.slices.unitStatsV3.realmId = targetRealm
        env.slices.unitStatsV3.layer = 12
        if (env.slices.unitStatsV3.layer0BaseStats) {
          env.slices.unitStatsV3.layer0BaseStats.wuXing = targetWuXing
          env.slices.unitStatsV3.layer0BaseStats.fuYuan = targetFuYuan
          if (withFighter) {
            env.slices.unitStatsV3.layer0BaseStats.tiLi = 60
            env.slices.unitStatsV3.layer0BaseStats.genGu = 60
            env.slices.unitStatsV3.layer0BaseStats.shenFa = 60
            env.slices.unitStatsV3.layer0BaseStats.neiLi = 60
          }
        }
        if (withFighter && env.slices.unitStatsV3.layer0WeaponMasteries) {
          for (const k of Object.keys(env.slices.unitStatsV3.layer0WeaponMasteries)) {
            env.slices.unitStatsV3.layer0WeaponMasteries[k] = 50
          }
        }
      }
      if (withFighter && env.slices.equipment?.equipped?.weapon) {
        const baseWep = env.slices.equipment.equipped.weapon
        env.slices.equipment.equipped.weapon = {
          ...baseWep,
          tierIndex: 0,
          rarity: 'legendary',
          v3SubAffixes: [
            { id: 'w6g_wl', statKey: 'weaponWeiLi', kind: 'flat', value: 2400, rollTier: 4 },
            { id: 'w6g_hp', statKey: 'maxHp', kind: 'flat', value: 1200, rollTier: 4 },
            { id: 'w6g_as', statKey: 'attackSpeedPct', kind: 'pct', value: 0.55, rollTier: 4 },
            { id: 'w6g_mp', statKey: 'maxMp', kind: 'flat', value: 2000, rollTier: 4 },
            { id: 'w6g_mpr', statKey: 'regenMpTurnPct', kind: 'pct', value: 0.2, rollTier: 4 },
          ],
        }
        for (const [slotId, tplId] of [
          ['helmet', 'mu_hau_thien'],
          ['armor', 'chien_bao_hau_thien'],
          ['boots', 'hai_hau_thien'],
          ['ring', 'nhan_hau_thien'],
          ['necklace', 'ngoc_boi_hau_thien'],
        ]) {
          env.slices.equipment.equipped[slotId] = {
            ...baseWep,
            instanceId: `w6g_cap_${slotId}`,
            templateId: tplId,
            nameKey: `items.${tplId}`,
            slotId,
            tierIndex: 0,
            rarity: 'legendary',
            baseModifiers: [],
            v3SubAffixes: [
              { id: `w6g_${slotId}_wl`, statKey: 'weaponWeiLi', kind: 'flat', value: 1600, rollTier: 4 },
              { id: `w6g_${slotId}_hp`, statKey: 'maxHp', kind: 'flat', value: 1200, rollTier: 4 },
              { id: `w6g_${slotId}_hpr`, statKey: 'regenHpTurnPct', kind: 'pct', value: 0.1, rollTier: 4 },
              { id: `w6g_${slotId}_cr`, statKey: 'critRate', kind: 'pct', value: 0.2, rollTier: 4 },
              { id: `w6g_${slotId}_cd`, statKey: 'critDmg', kind: 'pct', value: 0.4, rollTier: 4 },
            ],
          }
          env.slices.equipment.slotEnhanceLevels[slotId] = 20
        }
        env.slices.equipment.slotEnhanceLevels.weapon = 20
      }
      if (env.slices.xinfaV3) {
        const xf = env.slices.xinfaV3
        xf.ownedScrollIds = (xf.ownedScrollIds || []).filter((id) => id !== 'giang_ho_thai_huyen_than_cong')
        if (withFighter) {
          for (const sid of ['vo_dang_thai_cuc_than_cong', 'bk_vd_thai_cuc_kiem']) {
            if (!xf.ownedScrollIds.includes(sid)) xf.ownedScrollIds.push(sid)
          }
          xf.scrollGraphsById = xf.scrollGraphsById || {}
          xf.scrollGraphsById.vo_dang_thai_cuc_than_cong = {
            nodeLevels: { vdtctc_root: 1 },
            netPaidInsight: 500,
            netPaidCombatExp: 0,
            spellJingjieLevels: {},
          }
          xf.scrollGraphsById.bk_vd_thai_cuc_kiem = {
            nodeLevels: { bkvdtck_root: 1, bkvdtck_skill: 1 },
            netPaidInsight: 500,
            netPaidCombatExp: 0,
            spellJingjieLevels: { vo_dang_thai_cuc_kiem: 5 },
          }
          xf.xinfaDeck = xf.xinfaDeck || { mainScrollId: null, subScrollIds: [] }
          xf.xinfaDeck.mainScrollId = 'vo_dang_thai_cuc_than_cong'
          xf.learnedSkillIds = xf.learnedSkillIds || []
          if (!xf.learnedSkillIds.includes('vo_dang_thai_cuc_kiem')) {
            xf.learnedSkillIds.push('vo_dang_thai_cuc_kiem')
          }
          xf.equippedSkillLoadout = xf.equippedSkillLoadout || {
            slot1: 'vo_dang_thai_cuc_kiem',
            slot2: null,
            slot3: null,
            slot4: null,
            slotQ: null,
          }
          xf.equippedSkillLoadout.slot1 = 'vo_dang_thai_cuc_kiem'
          xf.skillCastCountsById = { ...(xf.skillCastCountsById || {}), vo_dang_thai_cuc_kiem: 2700 }
        }
      }
      if (env.slices.combat) {
        env.slices.combat.lastHpRatio = 1
        env.slices.combat.lastMpRatio = 1
        env.slices.combat.autoCombatEnabled = Boolean(withFighter)
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
        env.slices.wuxiaContent.kyNgoV1.nextRollEligibleAtMs = Date.now() + 99_999_999
        env.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds = (
          env.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds || []
        ).filter((id) => id !== 'giang_ho_thai_huyen_than_cong')
        env.slices.wuxiaContent.kyNgoV1.completedStepIds = [...doneSteps]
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
      targetFuYuan: fuYuan,
      withFighter: equipBossFighter,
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
    ({ tod, w }) => {
      window.__HKH_DEBUG__?.setEnvironmentMode?.({ timeOfDay: tod, weather: w })
    },
    { tod: timeOfDay, w: weather },
  )
  await page.waitForTimeout(800)
}

async function setCameraOrbit(page, yawDeg, elevDeg, distM) {
  await page.evaluate(
    ({ y, e, d }) => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      scene?.setCameraOrbitOverride?.(y, e, d)
    },
    { y: yawDeg, e: elevDeg, d: distM },
  )
  await page.waitForTimeout(650)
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

    const dhkFlags = {
      has_huyen_thiet_lenh: true,
      unlocked_dao_hiep_khach: true,
    }

    const shots45Only = process.argv.includes('--shots45-only')
    const shot1 = path.join(OUT_DIR, 'live_w6g_01_dao_hiep_khach_pier_banquet.png')
    const shot2 = path.join(OUT_DIR, 'live_w6g_02_dao_hiep_khach_stone_wall_summit.png')
    const shot3 = path.join(OUT_DIR, 'live_w6g_03_kn09c_libai_24_verses_modal.png')
    let wallAudit = null

    if (!shots45Only) {
      // ------------------------------------------------------------------
      // SHOT 1: 18C Establishing Panorama of South Pier, Black-Sail Boat, Stairs -> Dien Lap Bat Courtyard
      // ------------------------------------------------------------------
      await hopToZone(page, 'dao_hiep_khach', 2980, 2070, {
        timeOfDay: 'noon',
        weather: 'clear',
        worldTimeOfDay01: 0.42,
        completedStepIds: ['kn_09a', 'kn_09b'],
        storyFlags: dhkFlags,
      })
      await setCameraOrbit(page, -14, 25.5, 48.0)
      await page.waitForTimeout(900)
      await page.screenshot({ path: shot1 })

      // ------------------------------------------------------------------
      // SHOT 2: 18C Establishing Panorama of North Summit + full towering 24-verse dhk_thai_huyen_wall.glb + volcanic peaks
      // ------------------------------------------------------------------
      await hopToZone(page, 'dao_hiep_khach', 2898, 635, {
        timeOfDay: 'noon',
        weather: 'clear',
        worldTimeOfDay01: 0.44,
        completedStepIds: ['kn_09a', 'kn_09b'],
        storyFlags: dhkFlags,
      })
      await setCameraOrbit(page, 0, 15.5, 36.5)
      await page.waitForTimeout(900)
      await page.screenshot({ path: shot2 })

      // ------------------------------------------------------------------
      // SHOT 3: #9C Bespoke LiBaiStoneWallModal showing all 24 verses + 2 strictly neutral choices
      // ------------------------------------------------------------------
      const spawned9c = await page.evaluate(
        () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_09c', 'dao_hiep_khach') ?? null,
      )
      if (!spawned9c) throw new Error('forceSpawnAtCanonical(kn_09c, dao_hiep_khach) returned null')
      await page.waitForTimeout(600)
      const opened9c = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
      if (!opened9c) throw new Error('openModal() for kn_09c returned false')
      await page.locator('[data-testid="li-bai-stone-wall-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
      await page.waitForTimeout(500)

      wallAudit = await page.evaluate(() => {
        const verses = [...document.querySelectorAll('[data-testid="li-bai-verse"]')].map((el) => el.textContent?.trim() || '')
        const c1 = document.querySelector('[data-testid="ky-ngo-choice-kn_09c_study_poem_meaning"]')
        const c2 = document.querySelector('[data-testid="ky-ngo-choice-kn_09c_trace_raw_strokes"]')
        return {
          verseCount: verses.length,
          firstVerse: verses[0] || '',
          lastVerse: verses[verses.length - 1] || '',
          c1Class: c1?.className || '',
          c2Class: c2?.className || '',
          c1Text: c1?.textContent?.trim() || '',
          c2Text: c2?.textContent?.trim() || '',
        }
      })
      if (wallAudit.verseCount !== 24) {
        throw new Error(`Expected 24 Li Bai verses, got ${wallAudit.verseCount}`)
      }
      if (wallAudit.c1Class !== wallAudit.c2Class) {
        throw new Error(`Choice neutrality violated on LiBaiStoneWallModal: ${wallAudit.c1Class} vs ${wallAudit.c2Class}`)
      }
      await page.screenshot({ path: shot3 })

      // Live-verify #9C Choice 2 succeeds at permanent wuXing === 9!
      await page.locator('[data-testid="ky-ngo-choice-kn_09c_trace_raw_strokes"]').click()
      await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 10_000 })
      await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
      await page.waitForTimeout(300)
    }

    // ------------------------------------------------------------------
    // SHOT 4 & SHOT 5: #9D LIVE 2-Phase Huyen Anh Thach Bich Boss Duel + Thai Huyen Kinh Victory Modal
    // ------------------------------------------------------------------
    await hopToZone(page, 'dao_hiep_khach', 2898, 720, {
      timeOfDay: 'noon',
      weather: 'clear',
      worldTimeOfDay01: 0.44,
      completedStepIds: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: { ...dhkFlags, ky_ngo_9c_stone_wall_awakened: true },
      realmId: 'postnatal',
      wuXing: 9,
      fuYuan: 52,
      equipBossFighter: true,
    })
    await setCameraOrbit(page, 4, 18.5, 29.0)

    const spawned9d = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_09d', 'dao_hiep_khach') ?? null,
    )
    if (!spawned9d) throw new Error('forceSpawnAtCanonical(kn_09d, dao_hiep_khach) returned null')
    await page.waitForTimeout(600)
    const opened9d = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened9d) throw new Error('openModal() for kn_09d returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click().catch(() => undefined)
    await page.waitForTimeout(300)

    // Start live 2-phase Golden-Ink Boss Duel!
    await page.locator('[data-testid="ky-ngo-choice-kn_09d_duel_stone_phantom"]').click()
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })

    // Let real Auto-Combat fight live: capture Shot 4 once Boss is actively engaged in live clash (Phase 2 or < 5000 HP),
    // then wait for live Boss defeat & Thai Huyen Kinh victory modal for Shot 5!
    const shot4 = path.join(OUT_DIR, 'live_w6g_04_kn09d_boss_duel_live.png')
    let capturedShot4 = false
    const deadline = Date.now() + 340_000
    let lastLogMs = 0
    while (Date.now() < deadline) {
      const wonVisible = await page
        .locator('[data-testid="ky-ngo-awarded-scroll"]')
        .isVisible()
        .catch(() => false)
      if (wonVisible) break

      const diag = await page
        .evaluate(() => ({
          bossHp: document.querySelector('[data-testid="boss-hp-text"]')?.textContent?.trim() || null,
          phase: document.querySelector('[data-testid="boss-phase-badge"]')?.textContent?.trim() || null,
          modalOpen: Boolean(document.querySelector('[data-testid="ky-ngo-dialogue-modal"]')),
          simSec: document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || null,
        }))
        .catch(() => ({ bossHp: null, phase: null, modalOpen: false, simSec: null }))

      if (!capturedShot4 && diag.bossHp) {
        const curHp = Number(diag.bossHp.split('/')[0]?.trim() || '6500')
        if ((diag.phase && diag.phase.includes('II')) || (Number.isFinite(curHp) && curHp <= 3200)) {
          await page.screenshot({ path: shot4 })
          capturedShot4 = true
          console.log('[Shot 4 captured mid-Phase-2 duel]', JSON.stringify(diag))
        }
      }

      if (Date.now() - lastLogMs > 8_000) {
        lastLogMs = Date.now()
        console.log('[9D live duel progress]', JSON.stringify(diag))
      }
      await page.waitForTimeout(900)
    }
    if (!capturedShot4) {
      await page.screenshot({ path: shot4 })
    }
    await page.locator('[data-testid="ky-ngo-awarded-scroll"]').waitFor({ state: 'visible', timeout: 15_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click().catch(() => undefined)
    await page.waitForTimeout(350)

    const awardedText = (
      await page.locator('[data-testid="ky-ngo-awarded-scroll"]').textContent()
    )?.trim() || ''
    if (!awardedText.includes('Th\u00e1i Huy\u1ec1n')) {
      throw new Error(`Expected Thai Huyen Kinh scroll award banner, got "${awardedText}"`)
    }
    const shot5 = path.join(OUT_DIR, 'live_w6g_05_kn09d_thai_huyen_unlocked.png')
    await page.screenshot({ path: shot5 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          wallAudit,
          awardedText,
          pageErrors,
          shots: [shot1, shot2, shot3, shot4, shot5],
        },
        null,
        2,
      ),
    )

    if (pageErrors.length > 0) {
      throw new Error(`Captured ${pageErrors.length} page errors:\n${pageErrors.join('\n')}`)
    }
  } catch (err) {
    console.error('[capture_wave6g_dao_hiep_khach_thai_huyen] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
