// Cloud-portable live Moc Nhan Dojo capture for Wuxia 3D Combat Skill Kits (default: Nhien Moc Tu Bi Dao v8).
// Uses Playwright bundled Chromium (CPU SwiftShader by default, or hardware ANGLE/EGL when DOJO_USE_GPU=1).

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const REPO_ROOT = process.env.CLOUD_REPO_ROOT || process.cwd()
const SCRATCH_DIR = process.env.CLOUD_SCRATCH_DIR || path.join(REPO_ROOT, '.tmp_dojo')
const OUT_DIR = process.env.DOJO_RAW_DIR || path.join(SCRATCH_DIR, 'nhien_moc_dojo_v11')
const LIVE_OUT_DIR = process.env.DOJO_OUT_DIR || path.join(SCRATCH_DIR, 'thieu_lam_nhien_moc_live_v11')
const FILE_PREFIX = process.env.DOJO_PREFIX || 'nm_v11'
const URL = process.env.DOJO_URL || 'http://127.0.0.1:5173/'
const KIT_ID = process.env.DOJO_KIT_ID || 'shaolin_nhien_moc_tu_bi'
const USE_GPU = process.env.DOJO_USE_GPU === '1' || process.env.DOJO_USE_GPU === 'true'
const SAVE_KEY = 'hiep_khach_hanh.save.v1'

const ONLY_4 = process.argv.includes('--only-4')
const ONLY_4A = process.argv.includes('--only-4a')
const ONLY_4B = process.argv.includes('--only-4b')
const ONLY_123 = process.argv.includes('--only-123')
const ONLY_23 = process.argv.includes('--only-23')
const ONLY_3_AND_4B = process.argv.includes('--only-3-and-4b')
const ONLY_3_AND_4A = process.argv.includes('--only-3-and-4a')
const SKIP_4B = process.argv.includes('--skip-4b') || ONLY_4A
const SKIP_ASSET_CHECK = process.argv.includes('--skip-asset-check')
const SHOW_HELP = process.argv.includes('--help') || process.argv.includes('-h')

function printUsage() {
  console.log(
    [
      'Usage: node capture_nhien_moc_dojo.mjs [--only-123] [--only-23] [--only-4] [--only-4a] [--only-4b] [--only-3-and-4a] [--only-3-and-4b] [--skip-4b] [--skip-asset-check]',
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
  if (ONLY_23) {
    fs.rmSync(path.join(OUT_DIR, 'slot2_bat_phuong_wave'), { recursive: true, force: true })
    fs.rmSync(path.join(OUT_DIR, 'slot3_nhat_thiem_x'), { recursive: true, force: true })
  } else if (ONLY_4A) {
    fs.rmSync(path.join(OUT_DIR, 'slot4_phap_tuong_and_phach_tuyet'), { recursive: true, force: true })
  } else if (ONLY_4B) {
    fs.rmSync(path.join(OUT_DIR, 'slot4_khai_thien_1hp'), { recursive: true, force: true })
  } else if (ONLY_3_AND_4A) {
    fs.rmSync(path.join(OUT_DIR, 'slot3_nhat_thiem_x'), { recursive: true, force: true })
    fs.rmSync(path.join(OUT_DIR, 'slot4_phap_tuong_and_phach_tuyet'), { recursive: true, force: true })
  } else if (ONLY_3_AND_4B) {
    fs.rmSync(path.join(OUT_DIR, 'slot3_nhat_thiem_x'), { recursive: true, force: true })
    fs.rmSync(path.join(OUT_DIR, 'slot4_khai_thien_1hp'), { recursive: true, force: true })
  } else if (!ONLY_4 && !ONLY_123) {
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
  window.__SKIP_WEBGL_DRAW__ = true
  let vpW = 0
  let vpH = 0
  let shadowFrameCount = 0
  const dofLocs = new WeakSet()
  const glProtos = [
    window.WebGL2RenderingContext?.prototype,
    window.WebGLRenderingContext?.prototype,
  ].filter(Boolean)

  for (const Proto of glProtos) {
    const origVp = Proto.viewport
    Proto.viewport = function (x, y, w, h) {
      vpW = w
      vpH = h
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
    if (manual && !inStep && queued.size > 0) {
      return origRaf(cb)
    }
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
      shadowFrameCount = 0
      for (const [id, realId] of activeRealIds.entries()) {
        origCancel(realId)
        const cb = cbById.get(id)
        if (cb) queued.set(id, cb)
      }
      activeRealIds.clear()
      cbById.clear()
      return
    }
    window.__SKIP_WEBGL_DRAW__ = true
    const entries = [...queued.entries()]
    queued.clear()
    for (const [id, cb] of entries) {
      scheduleNativeRaf(id, cb)
    }
  }

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 25) => {
    inStep = true
    try {
      for (let s = 0; s < substeps; s++) {
        window.__SKIP_WEBGL_DRAW__ = s < substeps - 1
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
    } finally {
      inStep = false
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
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 88, clip: clipBox, animations: 'allow' })
  }
  await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
  console.log(`[CAPTURED ${name}] frames=${totalFrames} states=${JSON.stringify([...seen].slice(0, 14))}`)
}

async function waitForReadyAndFirstFrame(page) {
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 90_000 })
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function enrollAndPositionInDojo(page) {
  page.setDefaultTimeout(90_000)
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  await waitForReadyAndFirstFrame(page)

  await page.evaluate(
    ([key, kitId]) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      if (!coord) throw new Error('WorldScene coordinator not initialized')

      const p = coord.saveNow()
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
      coord.restoreAndSettle(p, now)
      coord.advanceSectTrial('thieu_lam', 3, 'xuat_gia')
      coord.enrollSect('thieu_lam', 'xuat_gia', kitId)
      coord.buyFromMerchant('shop_postnatal_weapon_cuu_hoan_saber', 'dojo_saber_1')
      coord.equipBagItem('dojo_saber_1')
      coord.equipCombatBox(kitId)

      const p2 = coord.saveNow()
      p2.savedAtMs = now
      p2.slices.clock.lastSavedWallMs = now
      p2.slices.clock.lastSettledAtMs = now
      p2.slices.world.currentZoneId = 'zone_starter_courtyard'
      p2.slices.world.position = { x: 1858, y: 1380 }
      p2.slices.combat.autoCombatEnabled = false
      p2.slices.combat.autoCastBySlot = { auto: true, special: false, agile: false, ultimate: false }
      p2.slices.combat.equippedCombatKitId = kitId
      p2.slices.player.baseStats = {
        strength: 45,
        dexterity: 26,
        intelligence: 120,
        attunement: 85,
        vitality: 240,
      }
      coord.restoreAndSettle(p2, now)
      const saved = coord.saveNow()
      window.localStorage.setItem(key, JSON.stringify(saved))
    },
    [SAVE_KEY, KIT_ID],
  )
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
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
          s?.playerRenderer?.getHeroActiveAction?.() === 'combat_idle_saber' &&
          v?.meshPackLoaded &&
          snap?.player?.equippedWeaponType === 'saber',
      )
    })
    if (ok) break
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(350)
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

      const heroGroup = s?.playerRenderer?.silhouetteSprite?.parent
      const scene = heroGroup?.parent?.parent
      if (scene && !window.__DOJO_CULLED__) {
        window.__DOJO_CULLED__ = true
        const cx = 3.2
        const cz = 19.4
        scene.traverse((obj) => {
          if (obj.userData?.interactiveKind === 'relay') {
            obj.visible = false
          }
          if (obj.name === 'WS3D_ProtoWutong_StaticActors') {
            for (const child of obj.children) {
              if (Math.hypot(child.position.x - cx, child.position.z - cz) > 26) {
                child.visible = false
              }
            }
          } else if (obj.name === 'WS3D_ProtoWutong_Instanced') {
            for (const inst of obj.children) {
              const arr = inst.instanceMatrix?.array
              if (!arr || typeof inst.count !== 'number') continue
              let kept = 0
              for (let i = 0; i < inst.count; i += 1) {
                const base = i * 16
                const ix = arr[base + 12]
                const iz = arr[base + 14]
                if (Math.hypot(ix - cx, iz - cz) <= 26) {
                  if (kept !== i) {
                    const dst = kept * 16
                    for (let m = 0; m < 16; m += 1) arr[dst + m] = arr[base + m]
                  }
                  kept += 1
                }
              }
              inst.count = kept
              if (kept === 0) inst.visible = false
              else inst.instanceMatrix.needsUpdate = true
            }
          }
        })
      }
    },
    [hx, hy, camPitch, camDist],
  )
  await page.waitForTimeout(150)
}

async function readDummyHp(page) {
  return page.evaluate(() => {
    const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
    const d = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
    return {
      hp: d?.hp ?? null,
      clip: snap?.player?.activeAnimClip ?? 'none',
      projs: snap?.projectiles?.length ?? 0,
    }
  })
}

async function captureNormalSlots(page) {
  if (!ONLY_3_AND_4B && !ONLY_3_AND_4A && !ONLY_23) {
    await resetHeroAt(page, 1858, 1380, 20.0, 21.5)
    const slot1HpTrace = []
    let prevHp1 = null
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
      const st = await readDummyHp(page)
      if (k === 2 || st.hp !== prevHp1) {
        slot1HpTrace.push({ k, hp: st.hp, clip: st.clip })
        prevHp1 = st.hp
      }
    })
    console.log('[SLOT1 HIT TIMING TRACE]', JSON.stringify(slot1HpTrace))
    await page.waitForTimeout(300)
  }

  if (!ONLY_3_AND_4B && !ONLY_3_AND_4A) {
    await resetHeroAt(page, 1756, 1380, 21.0, 26.0)
    const slot2HpTrace = []
    let prevHp2 = null
    await captureClip(
      page,
      'slot2_bat_phuong_wave',
      42,
      2,
      31,
      { x: 180, y: 115, width: 920, height: 490 },
      async (k) => {
        if (k === 2) await page.keyboard.press('Digit2')
        const st = await readDummyHp(page)
        if (k === 2 || st.hp !== prevHp2 || st.projs > 0) {
          slot2HpTrace.push({ k, hp: st.hp, projs: st.projs, clip: st.clip })
          prevHp2 = st.hp
        }
      },
    )
    console.log('[SLOT2 TWIN WAVE & HIT TIMING TRACE]', JSON.stringify(slot2HpTrace))
    await page.waitForTimeout(300)
  }

  await resetHeroAt(page, 1804, 1380, 21.0, 25.0)
  let midSkillX = null
  let waveLaunchX = null
  const slot3HpTrace = []
  let prevHp3 = null
  await captureClip(page, 'slot3_nhat_thiem_x', 44, 2, 31, { x: 200, y: 115, width: 880, height: 480 }, async (k) => {
    if (k === 2) await page.keyboard.press('Digit3')
    const st = await readDummyHp(page)
    if (k === 2 || st.hp !== prevHp3) {
      slot3HpTrace.push({ k, hp: st.hp, projs: st.projs, clip: st.clip })
      prevHp3 = st.hp
    }
    if (k === 12) {
      midSkillX = await page.evaluate(
        () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x,
      )
    }
    if (k === 19) {
      waveLaunchX = await page.evaluate(
        () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x,
      )
    }
    if (k === 40) {
      const endX = await page.evaluate(
        () => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x,
      )
      console.log('[NHAT THIEM ORIGIN CHECK]', JSON.stringify({ startX: 1804, midSkillX, waveLaunchX, endX }))
    }
  })
  console.log('[SLOT3 HIT TIMING TRACE]', JSON.stringify(slot3HpTrace))
  await page.waitForTimeout(350)
}

async function captureUltimateAndEmpoweredSlots(page) {
  await resetHeroAt(page, 1858, 1380, 22.0, 25.5)
  await page.evaluate(() => {
    const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
    if (!rt) return
    const dummy = rt.enemies.find((e) => e.spawnSpec.isImmortalDummy)
    if (dummy) {
      dummy.combatEntity.unreducedMaxHp = 8000
      dummy.combatEntity.maxHp = 8000
      dummy.combatEntity.currentHp = 8000
    }
    const mortals = rt.enemies.filter((e) => !e.spawnSpec.isImmortalDummy && e.combatEntity.alive).slice(0, 2)
    const pullSpots = [
      { x: 1808, y: 1282 },
      { x: 1998, y: 1456 },
    ]
    mortals.forEach((m, idx) => {
      const pt = pullSpots[idx]
      if (!pt) return
      m.position.x = pt.x
      m.position.y = pt.y
      m.homePosition.x = pt.x
      m.homePosition.y = pt.y
      m.combatEntity.unreducedMaxHp = 8000
      m.combatEntity.maxHp = 8000
      m.combatEntity.currentHp = 8000
      m.basicCooldownRemainingSec = 99
      m.actorState = 'idle'
      m.isMoving = false
    })
  })
  if (!ONLY_3_AND_4B && !ONLY_4B) {
    await captureClip(
      page,
      'slot4_phap_tuong_and_phach_tuyet',
      70,
      2,
      31,
      { x: 170, y: 50, width: 940, height: 570 },
      async (k) => {
        if (k === 2) await page.keyboard.press('Digit4')
        if (k === 8) {
          // Enable auto-combat right during the roar to prove uninterruptibleAnim locks all 50 frames before Phach Tuyet starts!
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene
              ?.getScene('WorldScene')
              ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }),
          )
        }
        if (k === 18) {
          const midRoar = await page.evaluate(() => {
            const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
            const pulled = (snap?.enemies ?? [])
              .filter((e) => e.x < 2100 && e.templateId !== 'moc_nhan_za001')
              .map((e) => ({ id: e.id, dist: Math.round(Math.hypot(e.x - (snap?.player?.x ?? 1858), e.y - (snap?.player?.y ?? 1380))) }))
            return { clip: snap?.player?.activeAnimClip, pulled }
          })
          console.log('[PHAP TUONG UNINTERRUPTIBLE + VORTEX PULL CHECK]', JSON.stringify(midRoar))
        }
        if (k === 63) {
          await page.evaluate(() =>
            window.__hkhPhaserGame?.scene
              ?.getScene('WorldScene')
              ?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }),
          )
        }
        if (k === 66) {
          await page.screenshot({ path: path.join(LIVE_OUT_DIR, `${FILE_PREFIX}_hud_swastika_lotus.png`), animations: 'allow' })
          const debuffCheck = await page.evaluate(() => {
            const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
            const d = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
            return d ? { hp: d.hp, maxHp: d.maxHp, activeDebuffs: d.activeDebuffs } : null
          })
          console.log('[KIM SAT LOTUS STACKS ON DUMMY]', JSON.stringify(debuffCheck))
        }
      },
    )
    await page.waitForTimeout(250)
  } else {
    await page.evaluate(() => {
      window.__SET_MANUAL_RAF__(true)
      window.__STEP_EXACT__(4, 32)
      window.__hkhPhaserGame?.scene
        ?.getScene('WorldScene')
        ?.initData?.coordinator?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'ultimate' })
      window.__STEP_EXACT__(44, 50)
      window.__SET_MANUAL_RAF__(false)
    })
    await page.waitForTimeout(150)
  }

  if (SKIP_4B) return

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
      if (e.spawnSpec.isImmortalDummy) {
        e.combatEntity.unreducedMaxHp = 600
        e.combatEntity.maxHp = 600
        rt.hitPipeline?.vitals?.restoreFullHp?.(e.combatEntity, 'regen', e.id)
      }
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
      if (k === 32) {
        await page.screenshot({ path: path.join(LIVE_OUT_DIR, `${FILE_PREFIX}_khai_thien_5waves.png`), animations: 'allow' })
      }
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
    if (!ONLY_4 && !ONLY_4A && !ONLY_4B) await captureNormalSlots(page)
    if (!ONLY_123 && !ONLY_23) await captureUltimateAndEmpoweredSlots(page)
    console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 5))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
