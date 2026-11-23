// Live Playwright P14 runtime smoke script for Map Creation Studio R1.
// Uses Edge/Chromium against a running Vite studio dev server (--url / MCS_P14_URL).
// Leaves zero temporary projects inside art-source/map-studio-projects.

import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

function parseArg(flag) {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null
}

const WORKTREE_GAME = resolve(process.cwd())
const BASE_URL = parseArg('--url') ?? process.env.MCS_P14_URL ?? 'http://localhost:5185/'
const SCREENSHOT_DIR = parseArg('--screenshot-dir') ?? join(tmpdir(), `mcs-p14-${process.pid}`)
const SAVE_SHOTS = parseArg('--save-screenshots') === '1' || parseArg('--screenshot-dir') !== null
const TEMP_SCENE_ID = 'mcs_p14_temp_test'
const TEMP_PROJECT_DIR = join(WORKTREE_GAME, 'art-source', 'map-studio-projects', TEMP_SCENE_ID)

const pkgJson = existsSync(join(WORKTREE_GAME, 'package.json'))
  ? join(WORKTREE_GAME, 'package.json')
  : join(WORKTREE_GAME, 'game', 'package.json')
const require = createRequire(pkgJson)
const { chromium } = require('@playwright/test')

async function run() {
  if (SAVE_SHOTS) mkdirSync(SCREENSHOT_DIR, { recursive: true })
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1520, height: 960 } })
  const consoleErrors = []
  const pageErrors = []
  const httpErrors = []

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push({ text: msg.text(), location: msg.location() })
    }
  })
  page.on('pageerror', (err) => {
    pageErrors.push(String(err))
  })
  page.on('response', (res) => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`)
  })

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' })
    await page.waitForSelector('canvas.editor-canvas')

    const inspectorText = await page.locator('aside.inspector').innerText()
    if (!inspectorText.includes('bundle ok') || !inspectorText.includes('topology isomorphism: PASS')) {
      throw new Error(`Unexpected initial inspector state:\n${inspectorText}`)
    }

    const extractHashes = async () => {
      return await page.evaluate(() => {
        const kv = [...document.querySelectorAll('aside.inspector .kv')]
        const get = (k) => kv.find((el) => el.textContent?.includes(k))?.querySelector('code')?.textContent?.trim() ?? ''
        return {
          walk: get('walkHash'),
          art: get('artHash'),
          rev: get('revision'),
          gate: document.querySelector('aside.inspector .gate')?.textContent?.trim(),
        }
      })
    }

    const h0 = await extractHashes()
    await page.selectOption('#backdrop-select', 'fakeRoadOverlay')
    const hSwap = await extractHashes()
    if (hSwap.walk !== h0.walk) throw new Error(`walkHash drifted after backdrop swap: ${h0.walk} -> ${hSwap.walk}`)
    if (hSwap.art === h0.art) throw new Error('artHash did not change after backdrop swap')

    await page.locator('aside.palette label:has-text("effective") input').check()
    await page.waitForTimeout(150)
    if (SAVE_SHOTS) {
      await page.screenshot({ path: join(SCREENSHOT_DIR, 'mcs-p14-editor.png') })
    }

    const canvas = page.locator('canvas.editor-canvas')
    const box = await canvas.boundingBox()
    if (!box) throw new Error('Editor canvas has no boundingBox')
    const toClient = (px, py) => ({
      x: box.x + (px / 1024) * box.width,
      y: box.y + (py / 768) * box.height,
    })

    await page.keyboard.press('b')
    for (const [px, py] of [[400, 360], [450, 360], [450, 410], [400, 410]]) {
      const pt = toClient(px, py)
      await page.mouse.click(pt.x, pt.y)
    }
    await page.keyboard.press('Enter')
    const staleText = await page.locator('aside.inspector').innerText()
    if (!staleText.includes('(stale - doc edited)')) {
      throw new Error('Expected stale badge after committing static blocker')
    }
    await page.locator('aside.inspector button:has-text("Compile bundle")').click()
    await page.waitForTimeout(100)

    await page.locator('aside.palette button:has-text("Undo")').click()
    const afterUndoText = await page.locator('aside.inspector').innerText()
    if (!afterUndoText.includes('(stale - doc edited)')) {
      throw new Error('Expected stale badge after Undo')
    }
    await page.locator('aside.palette button:has-text("Redo")').click()
    await page.locator('aside.inspector button:has-text("Compile bundle")').click()

    const center = toClient(512, 384)
    await page.mouse.move(center.x, center.y)
    await page.mouse.wheel(0, -120)
    await page.waitForTimeout(80)
    await page.keyboard.press('0')
    await page.waitForTimeout(80)

    // Test real disk persistence + JSONL CAS Freeze & Change Request on a temporary sceneId.
    const seedRes = await page.evaluate(async (sceneId) => {
      const r = await fetch(`/api/mcs/projects/${sceneId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schemaVersion: '2.3.0-mcs1',
          sceneId,
          projection: {
            projectionId: 'mcs-ortho-25d-v1',
            version: 1,
            canvas: { width: 1024, height: 768 },
            scale: 1,
            tierOffsets: { t0: { x: 0, y: 0 } },
            yPositive: 'down',
          },
          tiers: [{ id: 't0', elevationUnits: 0 }],
          actorProfiles: [{ id: 'human', footRadiusX: 10, footRadiusY: 5, plannerRadiusX: 15, plannerRadiusY: 9 }],
          walkRegions: [{
            id: 'main_floor',
            tierId: 't0',
            authoringSource: 'user-drawn',
            outer: [{ x: 100, y: 100 }, { x: 600, y: 100 }, { x: 600, y: 500 }, { x: 100, y: 500 }],
          }],
          walkHoles: [],
          staticBlockers: [],
          exclusionZones: [],
          connectors: [],
          spawns: [{ id: 'spawn_1', tierId: 't0', point: { x: 200, y: 250 }, actorProfileId: 'human' }],
          portals: [],
          requiredRoutes: [{
            id: 'r_main',
            actorProfileId: 'human',
            from: { point: { x: 200, y: 250 }, tierId: 't0' },
            to: { point: { x: 500, y: 400 }, tierId: 't0' },
            mustBeReachable: true,
          }],
          artSourceHashes: {},
          navigationStatus: 'draft',
          revision: 1,
        }),
      })
      return { status: r.status, body: await r.json() }
    }, TEMP_SCENE_ID)
    if (seedRes.status !== 200) throw new Error(`Failed seeding temp project: ${JSON.stringify(seedRes)}`)

    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('aside.palette select')
    const savedSelect = page.locator('aside.palette .group:has-text("Project & Fixtures") select')
    await savedSelect.selectOption(TEMP_SCENE_ID)
    await page.locator('aside.palette button:has-text("Load"):not(:has-text("spike")):not(:has-text("annex"))').click()
    await page.waitForTimeout(200)

    const loadedHashes = await extractHashes()
    if (loadedHashes.gate !== 'draft') throw new Error(`Expected loaded project gate=draft, got ${loadedHashes.gate}`)

    const gameRoot = dirname(pkgJson)
    const projectDir = join(gameRoot, 'art-source', 'map-studio-projects', TEMP_SCENE_ID)
    if (
      !existsSync(join(projectDir, 'source', 'scene.json')) ||
      !existsSync(join(projectDir, 'source', 'navigation.json'))
    ) {
      throw new Error('Split scene.json / navigation.json missing on disk')
    }

    await page.locator('aside.inspector button:has-text("Freeze navigation")').click()
    await page.waitForTimeout(250)
    const frozenHashes = await extractHashes()
    if (frozenHashes.gate !== 'locked') throw new Error(`Expected gate=locked after Freeze, got ${frozenHashes.gate}`)
    if (!existsSync(join(projectDir, 'approvals', 'ledger.jsonl'))) {
      throw new Error('approvals/ledger.jsonl missing on disk after Freeze')
    }

    await page.keyboard.press('w')
    const lockTestPt = toClient(220, 220)
    await page.mouse.click(lockTestPt.x, lockTestPt.y)
    const lockNotice = await page.locator('header .notice').innerText()
    if (!lockNotice.toLowerCase().includes('locked')) {
      throw new Error(`Expected lock warning notice when drawing on locked scene, got: ${lockNotice}`)
    }

    await page.locator('aside.inspector button:has-text("Request change (unlock)")').click()
    await page.waitForTimeout(250)
    const unlockedHashes = await extractHashes()
    if (unlockedHashes.gate !== 'draft' || !unlockedHashes.rev.startsWith('2')) {
      throw new Error(`Expected rev 2 & draft after Change Request, got ${JSON.stringify(unlockedHashes)}`)
    }

    await page.locator('aside.palette button:has-text("Load spike (zone 1)")').click()
    await page.waitForTimeout(150)
    await page.locator('header nav button:has-text("Runtime preview")').click()
    await page.waitForSelector('.runtime-tab canvas')
    await page.waitForTimeout(300)

    await page.locator('.runtime-tab select.select').selectOption('fakeRoadOverlay')
    await page.waitForTimeout(150)

    const rtCanvas = page.locator('.runtime-tab canvas')
    const rtBox = await rtCanvas.boundingBox()
    if (!rtBox) throw new Error('Phaser runtime canvas missing boundingBox')
    const walkTarget = {
      x: rtBox.x + (235 / 1024) * rtBox.width,
      y: rtBox.y + (405 / 768) * rtBox.height,
    }
    await page.mouse.click(walkTarget.x, walkTarget.y)
    await page.waitForTimeout(350)
    if (SAVE_SHOTS) {
      await page.screenshot({ path: join(SCREENSHOT_DIR, 'mcs-p14-runtime-fakeroad.png') })
    }

    await page.locator('.runtime-tab button:has-text("Use Annex Gate")').click()
    await page.waitForTimeout(150)
    const statusDenied = await page.locator('.runtime-tab .hint strong').innerText()
    if (!statusDenied.includes('denied')) {
      throw new Error(`Expected portal denial before flag_annex_pass, got: ${statusDenied}`)
    }

    await page.locator('.runtime-tab label:has-text("flag_annex_pass") input').check()
    await page.locator('.runtime-tab button:has-text("Use Annex Gate")').click()
    await page.waitForTimeout(250)
    const statusAnnex = await page.locator('.runtime-tab .hint strong').innerText()
    if (!statusAnnex.includes('mcs_synthetic_annex') || !statusAnnex.includes('180, 260')) {
      throw new Error(`Expected transition to mcs_synthetic_annex (180, 260), got: ${statusAnnex}`)
    }
    if (SAVE_SHOTS) {
      await page.screenshot({ path: join(SCREENSHOT_DIR, 'mcs-p14-runtime-annex.png') })
    }

    await page.locator('.runtime-tab button:has-text("Use Return Gate")').click()
    await page.waitForTimeout(250)
    const statusReturned = await page.locator('.runtime-tab .hint strong').innerText()
    if (!statusReturned.includes('mcs_synthetic_zone') || !statusReturned.includes('420, 560')) {
      throw new Error(`Expected return to mcs_synthetic_zone (420, 560), got: ${statusReturned}`)
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`Browser errors detected!\nConsole: ${JSON.stringify(consoleErrors)}\nPage: ${JSON.stringify(pageErrors)}\nHTTP: ${JSON.stringify(httpErrors)}`)
    }

    console.log(JSON.stringify({
      ok: true,
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      h0,
      hSwap,
      frozenHashes,
      unlockedHashes,
      statusDenied,
      statusAnnex,
      statusReturned,
    }, null, 2))
  } finally {
    await browser.close()
    const gameRoot = dirname(pkgJson)
    const projectDir = join(gameRoot, 'art-source', 'map-studio-projects', TEMP_SCENE_ID)
    if (existsSync(projectDir)) {
      rmSync(projectDir, { recursive: true, force: true })
    }
    if (existsSync(TEMP_PROJECT_DIR)) {
      rmSync(TEMP_PROJECT_DIR, { recursive: true, force: true })
    }
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
