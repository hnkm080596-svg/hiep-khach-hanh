// Live Moc Nhan Dojo v2 capture for Vo Dang #1: Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu).
// Captures 4 crisp 16-FPS sequences at { x: 1932, y: 1380 } Moc Nhan Bat Tu proving all 4 v2 fixes:
//   1. slot1_vo_chieu_dam_hat: 0 slash VFX, 0 spin/jump -> pure Dam => Hat mui kiem len + 1 continuous Taiji rising from feet to head + stationary wrong-side 0 Vital pop!
//   2. slot3_luu_van_free_dash: 0-target multi-stack E Luu Van single-glide passing 2 enemies (foot Taiji khai->dong)
//   3. slot4a_vital_angle_and_reset: Wrong side = 0 pop -> E dash to exposed side = Pops Vital -> Walk >240px away clears Vital -> Return <=185px spawns new Vital direction!
//   4. slot4b_tu_phuong_quy_nhat: Tu Phuong Hu Thuc (4 quadrants) -> cut all 4 sides -> Thai Cuc Quy Nhat detonation!

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const SCRATCH_DIR = process.env.CLOUD_SCRATCH_DIR || '/home/antigravity/work_scratch'
const OUT_DIR = process.env.DOJO_RAW_DIR || path.join(SCRATCH_DIR, 'vo_dang_thai_cuc_dojo_v2')
const LIVE_OUT_DIR = process.env.DOJO_OUT_DIR || path.join(SCRATCH_DIR, 'vo_dang_thai_cuc_live_v2')
const URL = process.env.DOJO_URL || 'http://127.0.0.1:5173/'
const SAVE_KEY = 'hiep_khach_hanh.save.v1'

const ONLY_SLOT = process.argv.find((a) => a.startsWith('--slot='))?.split('=')[1] || null

const RAF_INIT = () => {
  window.__SKIP_WEBGL_DRAW__ = true
  let vpW = 0
  let vpH = 0
  let shadowFrameCount = 0
  const dofLocs = new WeakSet()
  const glProtos = [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype].filter(Boolean)

  for (const Proto of glProtos) {
    const origVp = Proto.viewport
    Proto.viewport = function (x, y, w, h) {
      vpW = w; vpH = h
      if (w === 2048 && h === 2048 && !window.__SKIP_WEBGL_DRAW__) shadowFrameCount += 1
      return origVp.call(this, x, y, w, h)
    }
    const origClear = Proto.clear
    Proto.clear = function (mask) {
      if (window.__SKIP_WEBGL_DRAW__) return
      if (vpW === 2048 && vpH === 2048 && shadowFrameCount > 1 && shadowFrameCount % 4 !== 0) return
      return origClear.call(this, mask)
    }
    const origGetLoc = Proto.getUniformLocation
    Proto.getUniformLocation = function (prog, name) {
      const loc = origGetLoc.call(this, prog, name)
      if (loc && name === 'uDofEnabled') dofLocs.add(loc)
      return loc
    }
    const origU1f = Proto.uniform1f
    Proto.uniform1f = function (loc, v) {
      if (loc && dofLocs.has(loc)) return origU1f.call(this, loc, 0.0)
      return origU1f.call(this, loc, v)
    }
    for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      if (!Proto[fn]) continue
      const orig = Proto[fn]
      const isInst = fn.includes('Instanced')
      Proto[fn] = function (...args) {
        if (window.__SKIP_WEBGL_DRAW__) return
        if (vpW === 2048 && vpH === 2048) {
          if (isInst) return
          if (shadowFrameCount > 1 && shadowFrameCount % 4 !== 0) return
        }
        return orig.apply(this, args)
      }
    }
  }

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
      activeRealIds.delete(id); cbById.delete(id); lastTs = ts
      if (manual) { queued.set(id, cb); return }
      cb(ts)
    })
    activeRealIds.set(id, realId)
  }

  window.requestAnimationFrame = (cb) => {
    if (manual && !inStep && queued.size > 0) return origRaf(cb)
    const id = nextId++
    if (!manual) { scheduleNativeRaf(id, cb); return id }
    queued.set(id, cb)
    return id
  }

  window.cancelAnimationFrame = (id) => {
    queued.delete(id); cbById.delete(id)
    const realId = activeRealIds.get(id)
    if (realId !== undefined) { origCancel(realId); activeRealIds.delete(id) }
    else origCancel(id)
  }

  window.__SET_MANUAL_RAF__ = (enable) => {
    const nextManual = Boolean(enable)
    if (nextManual === manual) return
    manual = nextManual
    if (manual) {
      virtualTs = lastTs; shadowFrameCount = 0
      for (const [id, realId] of activeRealIds.entries()) {
        origCancel(realId)
        const cb = cbById.get(id)
        if (cb) queued.set(id, cb)
      }
      activeRealIds.clear(); cbById.clear()
      return
    }
    window.__SKIP_WEBGL_DRAW__ = true
    const entries = [...queued.entries()]
    queued.clear()
    for (const [id, cb] of entries) scheduleNativeRaf(id, cb)
  }

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 31) => {
    inStep = true
    try {
      for (let s = 0; s < substeps; s++) {
        window.__SKIP_WEBGL_DRAW__ = s < substeps - 1
        virtualTs += stepMs
        const entries = [...queued.entries()]
        queued.clear()
        for (const [, cb] of entries) {
          try { cb(virtualTs) } catch { /* ignore */ }
        }
      }
    } finally {
      inStep = false
    }
    return virtualTs
  }
}

async function captureClip(page, name, totalFrames, clipBox, perFrameHook) {
  const dir = path.join(OUT_DIR, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(12, 32)
  })
  const seen = new Set()
  for (let k = 0; k < totalFrames; k++) {
    if (perFrameHook) await perFrameHook(k)
    if (k > 0) await page.evaluate(() => window.__STEP_EXACT__(2, 31))
    const info = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      const dummy = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
      const vm = dummy?.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')?.vitalMask ?? 0
      return `${snap?.player?.pose ?? ''}:${snap?.player?.activeAnimClip ?? 'none'}:vm=${vm}`
    })
    seen.add(info)
    await page.screenshot({
      path: path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`),
      type: 'jpeg',
      quality: 88,
      clip: clipBox,
      animations: 'allow',
    })
  }
  await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
  console.log(`[CAPTURED ${name}] frames=${totalFrames} states=${JSON.stringify([...seen].slice(0, 14))}`)
}

async function enrollVoDangInDojo(page) {
  page.setDefaultTimeout(90_000)
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 90_000 })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

  await page.evaluate((key) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    if (!coord) throw new Error('WorldScene coordinator missing')
    const p = coord.saveNow()
    const now = Date.now()
    p.savedAtMs = now
    p.slices.clock.lastSavedWallMs = now
    p.slices.clock.lastSettledAtMs = now
    if (p.slices.equipment) p.slices.equipment.silver = 2500
    p.slices.world.currentZoneId = 'sect_vo_dang'
    p.slices.world.position = { x: 2054, y: 1688 }
    p.slices.world.unlockedZoneIds = ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam', 'sect_vo_dang']
    coord.restoreAndSettle(p, now)
    coord.advanceSectTrial('vo_dang', 3)
    coord.enrollSect('vo_dang', undefined, 'wudang_thai_cuc_vo_chieu')
    coord.buyFromMerchant('shop_postnatal_weapon_chan_vo_sword', 'dojo_sword_1')
    coord.equipBagItem('dojo_sword_1')
    coord.equipCombatBox('wudang_thai_cuc_vo_chieu')

    const p2 = coord.saveNow()
    p2.savedAtMs = now
    p2.slices.clock.lastSavedWallMs = now
    p2.slices.clock.lastSettledAtMs = now
    p2.slices.world.currentZoneId = 'zone_starter_courtyard'
    p2.slices.world.position = { x: 1858, y: 1380 }
    p2.slices.combat.autoCombatEnabled = false
    p2.slices.combat.autoCastBySlot = { auto: true, special: false, agile: false, ultimate: false }
    p2.slices.combat.equippedCombatKitId = 'wudang_thai_cuc_vo_chieu'
    p2.slices.player.baseStats = { strength: 85, dexterity: 120, intelligence: 145, attunement: 125, vitality: 220 }
    coord.restoreAndSettle(p2, now)
    window.localStorage.setItem(key, JSON.stringify(coord.saveNow()))
  }, SAVE_KEY)

  const t0 = Date.now()
  while (Date.now() - t0 < 40_000) {
    const ok = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const v = window.__HKH_DEBUG__?.getVfxStats?.()
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      return Boolean(
        s?.activeRenderedZoneId === 'zone_starter_courtyard' &&
          s?.playerRenderer?.is3dCelActive?.() &&
          s?.playerRenderer?.getHeroActiveAction?.() === 'combat_idle_sword' &&
          v?.meshPackLoaded &&
          snap?.player?.equippedWeaponType === 'sword',
      )
    })
    if (ok) break
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(400)
}

async function resetArena(page, hx, hy, camPitch = 19.8, camDist = 20.5, selectDummy = true) {
  await page.evaluate(([x, y, pitch, dist, sel]) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    const rt = coord?.combatRuntime
    s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
    s?.setCameraOrbitOverride?.(0, pitch, dist)
    if (rt?.hitPipeline) rt.hitPipeline.setRandomSource(() => 0.05)
    if (rt?.playerActor) {
      const p = rt.playerActor
      p.position.x = x; p.position.y = y
      p.aimAngleRad = 0; p.facing = 'east'
      p.cooldownBySlot.set('auto', 0)
      p.cooldownBySlot.set('agile', 0)
      if (p.chargesBySlot?.get('agile')) {
        const st = p.chargesBySlot.get('agile')
        st.charges = st.maxCharges
        st.rechargeRemainingSec = 0
      }
      p.combatEntity.currentMp = p.combatEntity.maxMp
      rt.vitalTracker?.reset?.()
      for (const e of rt.enemies) {
        if (!e.spawnSpec.isImmortalDummy) {
          e.position.x = 2600; e.position.y = 1100
          e.homePosition.x = 2600; e.homePosition.y = 1100
          e.basicCooldownRemainingSec = 99; e.actorState = 'idle'; e.isMoving = false
        } else {
          e.combatEntity.unreducedMaxHp = 5000; e.combatEntity.maxHp = 5000; e.combatEntity.currentHp = 5000
        }
      }
    }
    const snap = coord?.getSnapshot?.()
    const dummy = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
    if (sel && dummy) coord.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: false })
    else coord.dispatchCommand({ kind: 'clear_target' })

    const heroGroup = s?.playerRenderer?.silhouetteSprite?.parent
    const scene = heroGroup?.parent?.parent
    if (scene && !window.__DOJO_CULLED__) {
      window.__DOJO_CULLED__ = true
      const cx = 3.2; const cz = 19.4
      scene.traverse((obj) => {
        if (obj.userData?.interactiveKind === 'relay') obj.visible = false
        if (obj.name === 'WS3D_ProtoWutong_StaticActors') {
          for (const child of obj.children) {
            if (Math.hypot(child.position.x - cx, child.position.z - cz) > 26) child.visible = false
          }
        }
      })
    }
  }, [hx, hy, camPitch, camDist, selectDummy])
  await page.waitForTimeout(150)
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(LIVE_OUT_DIR, { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(RAF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`) })

  try {
    await enrollVoDangInDojo(page)

    // 1. [1] Auto v2: 0 slash VFX, 0 spin/jump -> Dam (feet Taiji opens) => Hat mui kiem len (SAME Taiji rises feet->head & closes)
    //    AND Hero stands on West (1862) while Vital is on East (bit1=2) -> 0 Vital pop across entire combo!
    if (!ONLY_SLOT || ONLY_SLOT === '1') {
      await resetArena(page, 1862, 1380, 19.5, 19.8, true)
      await captureClip(page, 'slot1_vo_chieu_dam_hat', 48, { x: 255, y: 120, width: 770, height: 465 }, async (k) => {
        if (k === 0) {
          // Ensure Moc Nhan's Vital is on East (vitalMask = 2) while Hero stands on West -> proves wrong side NEVER pops!
          await page.evaluate(() => {
            const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
            const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
            const st = dummy && rt?.vitalTracker?.states?.get?.(dummy.id)
            if (st) st.vitalMask = 2
          })
        }
        if (k === 2) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }),
          )
        }
        if (k === 38) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }),
          )
        }
        if (k === 24) {
          await page.screenshot({ path: path.join(LIVE_OUT_DIR, 'vd_v2_hud_elevating_taiji.png'), animations: 'allow' })
        }
      })
    }

    // 2. [3] E Luu Van 3-stack free glide without target -> foot Taiji khai -> dong
    if (!ONLY_SLOT || ONLY_SLOT === '3') {
      await resetArena(page, 1796, 1380, 21.5, 25.5, false)
      await page.evaluate(() => {
        const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
        const mortal = rt?.enemies?.find((e) => !e.spawnSpec.isImmortalDummy && e.combatEntity.alive)
        if (mortal) {
          mortal.position.x = 1866; mortal.position.y = 1380
          mortal.homePosition.x = 1866; mortal.homePosition.y = 1380
          mortal.combatEntity.unreducedMaxHp = 5000; mortal.combatEntity.maxHp = 5000; mortal.combatEntity.currentHp = 5000
          mortal.basicCooldownRemainingSec = 99; mortal.actorState = 'idle'; mortal.isMoving = false
        }
      })
      await captureClip(page, 'slot3_luu_van_free_dash', 40, { x: 185, y: 120, width: 910, height: 485 }, async (k) => {
        if (k === 3) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({
              kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 2020, y: 1380 },
            }),
          )
        }
        if (k === 19) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({
              kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1796, y: 1402 },
            }),
          )
        }
      })
    }

    // 3. [4a] Strict Directional Vital + Walk-Away Reset Proof:
    //    - k=1..12: Hero on West (1862) hits dummy whose Vital is North (bit2=4) -> 0 Vital pop!
    //    - k=14: Hero E-dashes onto North (1932,1316) -> POPS North Vital!
    //    - k=24..34: Hero moves far away (x=1665, dist=267px > 240px) -> Vital clears completely!
    //    - k=36..49: Hero returns within range (x=1852, dist=80px <= 185px) -> Brand-new Vital direction spawns!
    if (!ONLY_SLOT || ONLY_SLOT === '4a') {
      await resetArena(page, 1862, 1380, 22.0, 25.0, true)
      await captureClip(page, 'slot4a_vital_angle_and_reset', 50, { x: 185, y: 110, width: 910, height: 495 }, async (k) => {
        if (k === 0) {
          await page.evaluate(() => {
            const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
            const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
            const st = dummy && rt?.vitalTracker?.states?.get?.(dummy.id)
            if (st) st.vitalMask = 4 // North!
          })
        }
        if (k === 1) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }),
          )
        }
        if (k === 12) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }),
          )
        }
        if (k === 14) {
          // Dash North-East across North quadrant (y < 1380) -> pops North Vital!
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({
              kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1938, y: 1308 },
            }),
          )
        }
        if (k === 25) {
          // Disengage far West (> 240px from dummy 1932) -> clears Vital!
          await page.evaluate(() => {
            const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
            const p = coord?.combatRuntime?.playerActor
            if (p) {
              p.position.x = 1664; p.position.y = 1380; p.facing = 'west'
            }
          })
        }
        if (k === 36) {
          // Walk back into engage range (<= 185px) -> spawns a fresh Vital direction!
          await page.evaluate(() => {
            const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
            const p = coord?.combatRuntime?.playerActor
            if (p) {
              p.position.x = 1854; p.position.y = 1380; p.facing = 'east'
            }
          })
        }
      })
    }

    // 4. [4b] Tu Phuong Hu Thuc (4 Quadrants) -> Cut all 4 sides -> Thai Cuc Quy Nhat detonation!
    if (!ONLY_SLOT || ONLY_SLOT === '4b') {
      await resetArena(page, 1864, 1380, 22.5, 24.5, true)
      await captureClip(page, 'slot4b_tu_phuong_quy_nhat', 52, { x: 195, y: 105, width: 890, height: 505 }, async (k) => {
        if (k === 1) {
          await page.evaluate(() => {
            const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
            const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
            if (dummy && rt?.activeVitalSpec) rt.vitalTracker?.activateGrandArrayOnTarget?.(dummy, rt.activeVitalSpec)
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true })
          })
        }
        if (k === 11) {
          // West (q=3) just popped on Hit 1! Turn off auto and cut North (q=2): (1864,1380) -> (2006,1316)
          await page.evaluate(() => {
            const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
            coord?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false })
            coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 2020, y: 1310 } })
          })
        }
        if (k === 21) {
          // Cut East (q=1): (2006,1316) -> (1939,1457)
          await page.evaluate(() => {
            const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
            if (rt?.playerActor?.chargesBySlot?.get('agile')) rt.playerActor.chargesBySlot.get('agile').charges = 3
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({
              kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1932, y: 1472 },
            })
          })
        }
        if (k === 31) {
          // Cut South (q=0): (1939,1457) -> (1825,1350) -> completes 4/4 & detonates Thai Cuc Quy Nhat!
          await page.evaluate(() => {
            const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
            if (rt?.playerActor?.chargesBySlot?.get('agile')) rt.playerActor.chargesBySlot.get('agile').charges = 3
            window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({
              kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1845, y: 1365 },
            })
          })
        }
      })
    }

    console.log('[VO DANG DOJO V2 ERRORS]', errors.length, errors.slice(0, 5))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
