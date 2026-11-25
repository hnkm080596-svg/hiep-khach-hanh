// Cloud-portable live Moc Nhan Dojo capture for Wuxia 3D Combat Skill Kits (default: Nhien Moc Tu Bi Dao v8).
// Uses Playwright bundled Chromium (CPU SwiftShader by default, or hardware ANGLE/EGL when DOJO_USE_GPU=1).

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const REPO_ROOT = process.env.CLOUD_REPO_ROOT || process.cwd()
const SCRATCH_DIR = process.env.CLOUD_SCRATCH_DIR || path.join(REPO_ROOT, '.tmp_dojo')
const OUT_DIR = process.env.DOJO_RAW_DIR || path.join(SCRATCH_DIR, 'nhien_moc_dojo_v8')
const LIVE_OUT_DIR = process.env.DOJO_OUT_DIR || path.join(SCRATCH_DIR, 'thieu_lam_nhien_moc_live_v8')
const URL = process.env.DOJO_URL || 'http://127.0.0.1:5173/'
const KIT_ID = process.env.DOJO_KIT_ID || 'shaolin_nhien_moc_tu_bi'
const USE_GPU = process.env.DOJO_USE_GPU === '1' || process.env.DOJO_USE_GPU === 'true'
const SAVE_KEY = 'hiep_khach_hanh.save.v1'
const EQUIP_BUTTON_LABEL = 'M\u1eb7c'

const ONLY_4 = process.argv.includes('--only-4')
const ONLY_123 = process.argv.includes('--only-123')
const SKIP_ASSET_CHECK = process.argv.includes('--skip-asset-check')
const SHOW_HELP = process.argv.includes('--help') || process.argv.includes('-h')

function printUsage() {
  console.log(
    [
      'Usage: node capture_nhien_moc_dojo.mjs [--only-123] [--only-4] [--skip-asset-check]',
      '',
      'Environment variables:',
      '  CLOUD_REPO_ROOT   Git repository root (default: process.cwd())',
      '  CLOUD_SCRATCH_DIR Fast local SSD scratch dir (default: <REPO_ROOT>/.tmp_dojo)',
      '  DOJO_RAW_DIR      Raw per-frame JPEG output dir (default: <SCRATCH>/nhien_moc_dojo_v8)',
      '  DOJO_OUT_DIR      Live PNG/GIF proof output dir (default: <SCRATCH>/thieu_lam_nhien_moc_live_v8)',
      '  DOJO_URL          Running Vite dev server URL (default: http://127.0.0.1:5173/)',
      '  DOJO_USE_GPU      Set to 1 on GCE NVIDIA L4 (DISPLAY=:0) for hardware EGL/GL; 0 for SwiftShader',
      '  DOJO_KIT_ID       Combat kit ID to equip (default: shaolin_nhien_moc_tu_bi)',
    ].join('\n'),
  )
}

function verifyPublishedAssetsPreflight() {
  if (SKIP_ASSET_CHECK) return
  const landscapePath = path.join(REPO_ROOT, 'public/assets/ws3d/proto_wutong/landscape.glb')
  if (fs.existsSync(landscapePath)) return

  console.error(
    [
      `[PREFLIGHT FAIL] Missing required 3D binary asset: ${landscapePath}`,
      'Published binary assets are stored on the 30 TB Google Drive mirror and are not tracked in Git.',
      'Pull them into local SSD workspace first by running:',
      `  CLOUD_REPO_ROOT="${REPO_ROOT}" bash infra/cloud/sync/sync_assets_from_drive.sh pull-assets`,
    ].join('\n'),
  )
  process.exit(1)
}

function prepareOutputDirectories() {
  if (!ONLY_4 && !ONLY_123) {
    fs.rmSync(OUT_DIR, { recursive: true, force: true })
  } else if (ONLY_4) {
    fs.rmSync(path.join(OUT_DIR, 'slot4_phap_tuong_and_phach_tuyet'), { recursive: true, force: true })
    fs.rmSync(path.join(OUT_DIR, 'slot4_khai_thien_1hp'), { recursive: true, force: true })
  } else if (ONLY_123) {
    for (const sub of ['slot1_tu_bi_1b', 'slot2_bat_phuong_wave', 'slot3_nhat_thiem_x']) {
      fs.rmSync(path.join(OUT_DIR, sub), { recursive: true, force: true })
    }
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(LIVE_OUT_DIR, { recursive: true })
}

const RAF_INIT = () => {
  const origRaf = window.requestAnimationFrame.bind(window)
  const origCancel = window.cancelAnimationFrame.bind(window)
  let manual = false
  let nextId = 1
  let lastTs = performance.now()
  let virtualTs = lastTs
  const queued = new Map()
  const activeRealIds = new Map()

  const scheduleNativeRaf = (id, cb) => {
    const realId = origRaf((ts) => {
      activeRealIds.delete(id)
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
    const realId = activeRealIds.get(id)
    if (realId !== undefined) {
      origCancel(realId)
      activeRealIds.delete(id)
    }
  }

  window.__SET_MANUAL_RAF__ = (enable) => {
    const nextManual = Boolean(enable)
    if (nextManual === manual) return
    manual = nextManual
    if (manual) {
      virtualTs = lastTs
      return
    }
    const entries = [...queued.entries()]
    queued.clear()
    for (const [id, cb] of entries) {
      scheduleNativeRaf(id, cb)
    }
  }

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 25) => {
    for (let s = 0; s < substeps; s++) {
      virtualTs += stepMs
      const entries = [...queued.entries()]
      queued.clear()
      for (const [, cb] of entries) {
        try {
          cb(virtualTs)
        } catch {
          /* ignore frame callback error */
        }
      }
    }
    return virtualTs
  }
}

async function captureClip(page, name, totalFrames, stepSubsteps, stepMs, clipBox, perFrameHook) {
  const dir = path.join(OUT_DIR, name)
  fs.mkdirSync(dir, { recursive: true })
  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(12, 32)
  })
  const seen = new Set()
  for (let k = 0; k < totalFrames; k++) {
    if (perFrameHook) await perFrameHook(k)
    if (k > 0) {
      await page.evaluate(([sub, ms]) => window.__STEP_EXACT__(sub, ms), [stepSubsteps, stepMs])
    }
    const info = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      return `${snap?.player?.pose ?? ''}:${snap?.player?.activeAnimClip ?? 'none'}:aura=${snap?.player?.weaponAuraKind ?? 'none'}`
    })
    seen.add(info)
    const framePath = path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`)
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 88, clip: clipBox })
  }
  await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
  console.log(`[CAPTURED ${name}] frames=${totalFrames} states=${JSON.stringify([...seen].slice(0, 14))}`)
}

async function enrollAndPositionInDojo(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.evaluate((k) => window.localStorage.removeItem(k), SAVE_KEY)
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })
  await page.getByTestId('btn-save-now').click()
  await page.waitForTimeout(150)

  await page.evaluate((key) => {
    const p = JSON.parse(window.localStorage.getItem(key))
    const now = Date.now()
    p.savedAtMs = now
    p.slices.clock.lastSavedWallMs = now
    p.slices.clock.lastSettledAtMs = now
    if (p.slices.equipment) p.slices.equipment.silver = 2500
    p.slices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    p.slices.world.position = { x: 2054, y: 1688 }
    p.slices.world.unlockedZoneIds = [
      'zone_starter_courtyard',
      'town_gia_hung',
      'road_so_cap_giang_nam',
      'sect_tung_son_thieu_lam',
    ]
    window.localStorage.setItem(key, JSON.stringify(p))
  }, SAVE_KEY)
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })

  // Enroll Thieu Lam + selected starter kit + equip Cuu Hoan Gioi Dao (wp3001a)
  await page.getByTestId('btn-drawer-sect').click()
  await page.waitForSelector('[data-testid="btn-trial-thieu_lam"]', { timeout: 15_000 })
  const trialBtn = page.getByTestId('btn-trial-thieu_lam')
  await trialBtn.click()
  await trialBtn.click()
  await trialBtn.click()
  await page.getByTestId('btn-branch-thieu_lam-xuat_gia').click()
  await page.getByTestId(`btn-starter-kit-${KIT_ID}`).click()
  await page.getByTestId('btn-enroll-thieu_lam').click()
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-merchant').click()
  await page.waitForSelector('[data-testid="btn-buy-shop_postnatal_weapon_cuu_hoan_saber"]', { timeout: 15_000 })
  await page.getByTestId('btn-buy-shop_postnatal_weapon_cuu_hoan_saber').click()
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-equipment').click()
  await page.getByTestId('equipment-panel').getByRole('button', { name: EQUIP_BUTTON_LABEL }).first().click()
  await page.getByTestId('btn-close-m2-drawer').click()
  await page.getByTestId('btn-save-now').click()
  await page.waitForTimeout(150)

  await page.evaluate(
    ([key, kitId]) => {
      const p = JSON.parse(window.localStorage.getItem(key))
      const now = Date.now()
      p.savedAtMs = now
      p.slices.clock.lastSavedWallMs = now
      p.slices.clock.lastSettledAtMs = now
      p.slices.world.currentZoneId = 'zone_starter_courtyard'
      p.slices.world.position = { x: 1858, y: 1380 }
      p.slices.combat.autoCombatEnabled = false
      p.slices.combat.autoCastBySlot = { auto: true, special: false, agile: false, ultimate: false }
      p.slices.combat.equippedCombatKitId = kitId
      p.slices.player.baseStats = {
        strength: 45,
        dexterity: 26,
        intelligence: 120,
        attunement: 85,
        vitality: 240,
      }
      window.localStorage.setItem(key, JSON.stringify(p))
    },
    [SAVE_KEY, KIT_ID],
  )
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })
}

async function waitForWs3dDojoReady(page) {
  const t0 = Date.now()
  while (Date.now() - t0 < 40_000) {
    const ok = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const v = window.__HKH_DEBUG__?.getVfxStats?.()
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      return Boolean(
        s?.activeRenderedZoneId === 'zone_starter_courtyard' &&
          s?.playerRenderer?.is3dCelActive?.() &&
          v?.meshPackLoaded &&
          snap?.player?.equippedWeaponType === 'saber',
      )
    })
    if (ok) break
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(650)
}

async function resetHeroAt(page, hx, hy, camPitch = 20.5, camDist = 23.0) {
  await page.evaluate(
    ([x, y, pitch, dist]) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      const rt = coord?.combatRuntime
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, pitch, dist)
      if (rt?.playerActor) {
        const p = rt.playerActor
        p.position.x = x
        p.position.y = y
        p.aimAngleRad = 0
        p.facing = 'east'
        p.cooldownBySlot.set('auto', 0)
        p.cooldownBySlot.set('special', 0)
        p.cooldownBySlot.set('agile', 0)
        p.cooldownBySlot.set('ultimate', 0)
        p.combatEntity.currentMp = p.combatEntity.maxMp
        rt.reactionAdapter?.reset?.()
        for (const e of rt.enemies) {
          if (!e.spawnSpec.isImmortalDummy) {
            e.position.x = 2600
            e.position.y = 1100
            e.homePosition.x = 2600
            e.homePosition.y = 1100
            e.basicCooldownRemainingSec = 99
            e.actorState = 'idle'
            e.isMoving = false
          } else {
            rt.timedStatuses?.clearOutOfCombatDebuffs?.(e, rt.hitPipeline.vitals)
            rt.hitPipeline?.vitals?.restoreFullHp?.(e.combatEntity, 'regen', e.id)
          }
        }
      }
      const snap = coord?.getSnapshot?.()
      const dummy = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
      if (dummy) coord.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: false })
    },
    [hx, hy, camPitch, camDist],
  )
  await page.waitForTimeout(250)
}

async function captureNormalSlots(page) {
  await resetHeroAt(page, 1858, 1380, 20.0, 21.5)
  await captureClip(page, 'slot1_tu_bi_1b', 46, 2, 31, { x: 260, y: 145, width: 760, height: 430 }, async (k) => {
    if (k === 2) {
      await page.evaluate(() =>
        window.__hkhPhaserGame?.scene
          ?.getScene('WorldScene')
          ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }),
      )
    }
    if (k === 21) {
      await page.evaluate(() =>
        window.__hkhPhaserGame?.scene
          ?.getScene('WorldScene')
          ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }),
      )
    }
  })
  await page.waitForTimeout(300)

  await resetHeroAt(page, 1830, 1380, 21.0, 24.0)
  await captureClip(
    page,
    'slot2_bat_phuong_wave',
    34,
    2,
    31,
    { x: 200, y: 120, width: 880, height: 480 },
    async (k) => {
      if (k === 2) await page.keyboard.press('Digit2')
    },
  )
  await page.waitForTimeout(300)

  await resetHeroAt(page, 1795, 1380, 21.0, 25.0)
  let midSkillX = null
  await captureClip(page, 'slot3_nhat_thiem_x', 56, 2, 31, { x: 200, y: 115, width: 880, height: 480 }, async (k) => {
    if (k === 2) await page.keyboard.press('Digit3')
    if (k === 22) {
      midSkillX = await page.evaluate(
        () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x,
      )
    }
    if (k === 52) {
      const endX = await page.evaluate(
        () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x,
      )
      console.log('[NHAT THIEM RETURN CHECK]', JSON.stringify({ startX: 1795, midSkillX, endX }))
    }
  })
  await page.waitForTimeout(350)
}

async function captureUltimateAndEmpoweredSlots(page) {
  await resetHeroAt(page, 1858, 1380, 22.0, 25.0)
  await captureClip(
    page,
    'slot4_phap_tuong_and_phach_tuyet',
    54,
    2,
    31,
    { x: 180, y: 55, width: 920, height: 560 },
    async (k) => {
      if (k === 2) await page.keyboard.press('Digit4')
      if (k === 22) {
        await page.evaluate(() =>
          window.__hkhPhaserGame?.scene
            ?.getScene('WorldScene')
            ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }),
        )
      }
      if (k === 44) {
        await page.evaluate(() =>
          window.__hkhPhaserGame?.scene
            ?.getScene('WorldScene')
            ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }),
        )
      }
      if (k === 50) {
        await page.screenshot({ path: path.join(LIVE_OUT_DIR, 'nm_v8_hud_swastika_lotus.png') })
        const debuffCheck = await page.evaluate(() => {
          const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
          const d = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
          return d ? { hp: d.hp, maxHp: d.maxHp, activeDebuffs: d.activeDebuffs } : null
        })
        console.log('[KIM SAT LOTUS STACKS ON DUMMY]', JSON.stringify(debuffCheck))
      }
    },
  )
  if (ONLY_4) return
  await page.waitForTimeout(250)

  await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    const rt = coord?.combatRuntime
    if (!rt?.playerActor) return
    const p = rt.playerActor
    p.position.x = 1796
    p.position.y = 1380
    p.aimAngleRad = 0
    p.facing = 'east'
    p.cooldownBySlot.set('special', 0)
    p.combatEntity.currentMp = p.combatEntity.maxMp
    s?.setCameraOrbitOverride?.(0, 22.0, 26.5)
    for (const e of rt.enemies) {
      rt.timedStatuses?.clearOutOfCombatDebuffs?.(e, rt.hitPipeline.vitals)
      if (e.spawnSpec.isImmortalDummy) rt.hitPipeline?.vitals?.restoreFullHp?.(e.combatEntity, 'regen', e.id)
    }
    const mortal = rt.enemies.find((e) => !e.spawnSpec.isImmortalDummy && e.combatEntity.alive)
    if (mortal) {
      mortal.position.x = 1854
      mortal.position.y = 1380
      mortal.homePosition.x = 1854
      mortal.homePosition.y = 1380
      mortal.combatEntity.unreducedMaxHp = 100
      mortal.combatEntity.maxHp = 100
      mortal.combatEntity.currentHp = 100
      mortal.basicCooldownRemainingSec = 99
      mortal.actorState = 'idle'
      mortal.isMoving = false
      coord.dispatchCommand({ kind: 'select_target', actorId: mortal.id, engage: false })
    }
  })
  await page.waitForTimeout(180)

  await captureClip(
    page,
    'slot4_khai_thien_1hp',
    50,
    2,
    31,
    { x: 180, y: 55, width: 920, height: 560 },
    async (k) => {
      if (k === 2) await page.keyboard.press('Digit2')
      if (k === 32) await page.screenshot({ path: path.join(LIVE_OUT_DIR, 'nm_v8_khai_thien_5waves.png') })
      if (k === 46) {
        const mercy = await page.evaluate(() => {
          const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
          const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
          const m = rt?.enemies?.find((e) => !e.spawnSpec.isImmortalDummy && e.position.x < 2100)
          const sm = snap?.enemies?.find((e) => e.id === m?.id)
          const dm = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
          return {
            bandit: m
              ? {
                  id: m.id,
                  hp: m.combatEntity.currentHp,
                  maxHp: m.combatEntity.maxHp,
                  unreducedMaxHp: m.combatEntity.unreducedMaxHp,
                  alive: m.combatEntity.alive,
                  activeDebuffs: sm?.activeDebuffs,
                }
              : null,
            dummy: dm ? { hp: dm.hp, maxHp: dm.maxHp, activeDebuffs: dm.activeDebuffs } : null,
          }
        })
        console.log('[TU BI + 5-WAVE KIM SAT CHECK]', JSON.stringify(mercy))
      }
    },
  )
}

async function main() {
  if (SHOW_HELP) {
    printUsage()
    return
  }
  verifyPublishedAssetsPreflight()
  prepareOutputDirectories()

  const gpuArgs = USE_GPU
    ? ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  const browser = await chromium.launch({ headless: true, args: gpuArgs })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(RAF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
  })

  try {
    await enrollAndPositionInDojo(page)
    await waitForWs3dDojoReady(page)
    if (!ONLY_4) await captureNormalSlots(page)
    if (!ONLY_123) await captureUltimateAndEmpoweredSlots(page)
    console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 5))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
