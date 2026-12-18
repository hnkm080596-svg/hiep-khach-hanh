// Cloud-portable live Moc Nhan Dojo v4 capture for all 3 Vo Dang Combat Heart Methods (15 clips):
//   Kit #1 (wudang_thai_cuc_vo_chieu, wp2001a):
//     - vd1_v2_lac_anh_2casts (62f): ~45-deg 3D perspective (camYaw=34, camPitch=22, camDist=22) of DoubleSide Hero<->Dummy Taiji + 2-cast S-curve fish split
//     - vd1_v2_luu_van_tu_phuong (54f): [2] W cloud ribbons + [3] E flank glides + [4] R Tu Phuong Quy Nhat detonation
//   Kit #2 (wudang_luong_nghi_hoa_kinh, fist):
//     - vd2_v2_normal_parry_du_long (54f): Normal Parry HL-Q5 full 70f clip + golden BONG clones + dragon palm lunge
//     - vd2_v2_perfect_parry_du_than (56f): Perfect Parry HL-Q6 open courtyard (Hero 1784, Dummy 1860 -> behind 1916 -> return 1784, 0 tent roof)
//     - vd2_v2_di_hoa_orig6a (46f): [2] W ORIG-6A golden ground swirl/shock-burst (0 pink lotus) + [3] E flat Yin-Yang mark
//     - vd2_v2_bagua_8quai_da_ty (56f): [4] R CL-R2 8-station rapid pale-gold fist barrage
//   Kit #3A (wudang_chan_vo_that_tiet, wp2005a on back - 1..6 Hit Selector):
//     - vd3_v2_kc1_hit1..6 (30f, 36f, 42f, 48f, 54f, 62f): dynamic MP threshold -> N wp2005a back swords -> N piercing launches -> N/8 foot Bagua
//   Kit #3B (wudang_chan_vo_that_tiet - separate W, E, R clips):
//     - vd3_v2_w_that_tinh_prison (60f): elevated (camPitch=27.5, camDist=23) pure 7-Star Big Dipper + 7 wp2005a swords (#1->#7)
//     - vd3_v2_e_dap_hac_backleap (34f): ONLY [3] E from {1810, 1380} facing West -> ~138px East backleap to ~1948 (endX - startX >= 95)
//     - vd3_v2_r_target_bagua_8hit_dai_kiem (52f): [4] R target-foot Bagua 5/8 -> 6/8 -> 7/8 -> 8/8 -> 3.1x wp2005a Bac Dau Dai Kiem + +45% MaxMP

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const REPO_ROOT = process.env.CLOUD_REPO_ROOT || process.cwd()
const SCRATCH_DIR = process.env.CLOUD_SCRATCH_DIR || path.join(REPO_ROOT, '.tmp_dojo')
const OUT_DIR = process.env.DOJO_RAW_DIR || path.join(SCRATCH_DIR, 'vo_dang_all3_raw_v2')
const LIVE_OUT_DIR = process.env.DOJO_OUT_DIR || path.join(SCRATCH_DIR, 'vo_dang_all3_live_v2')
const URL = process.env.DOJO_URL || 'http://127.0.0.1:5173/'
const USE_GPU = process.env.DOJO_USE_GPU === '1' || process.env.DOJO_USE_GPU === 'true'
const SAVE_KEY = 'hiep_khach_hanh.save.v1'

function readCliOption(flag) {
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i]
    if (arg === flag && i + 1 < process.argv.length) return process.argv[i + 1]
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1)
  }
  return null
}

const ONLY_CLIP = readCliOption('--clip')
const ONLY_KIT = readCliOption('--kit')?.toLowerCase() || null
const SKIP_DONE = process.argv.includes('--skip-done')

function shouldRun(kitTag, clipName, totalFrames) {
  if (ONLY_CLIP) return clipName === ONLY_CLIP
  if (ONLY_KIT) {
    const tag = String(kitTag).toLowerCase()
    if (ONLY_KIT === '3') {
      if (tag !== '3a' && tag !== '3b') return false
    } else if (tag !== ONLY_KIT) {
      return false
    }
  }
  const lastFrame = `f_${String(Math.max(1, totalFrames - 1)).padStart(4, '0')}.jpg`
  if (SKIP_DONE && fs.existsSync(path.join(OUT_DIR, clipName, lastFrame))) return false
  return true
}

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
          try {
            cb(virtualTs)
          } catch {
            /* ignore */
          }
        }
      }
    } finally {
      inStep = false
    }
    return virtualTs
  }
}

async function captureClip(page, name, totalFrames, clipBox, perFrameHook, opts = {}) {
  const settleSteps = opts.settleSteps ?? 12
  const settleStepMs = opts.settleStepMs ?? 32
  const dir = path.join(OUT_DIR, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  await page.evaluate(
    ([steps, stepMs]) => {
      window.__SET_MANUAL_RAF__(true)
      window.__STEP_EXACT__(Math.max(1, steps), steps > 0 ? stepMs : 16)
    },
    [settleSteps, settleStepMs],
  )
  const seen = new Set()
  const telemetry = []
  for (let k = 0; k < totalFrames; k++) {
    if (perFrameHook) await perFrameHook(k)
    if (k > 0) await page.evaluate(() => window.__STEP_EXACT__(2, 31))
    const frameSample = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const snap = s?.lastSnapshot ?? s?.initData?.coordinator?.getSnapshot?.()
      const p = snap?.player
      const dummy = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
      const baguaDebuff = dummy?.activeDebuffs?.find(
        (d) => d.baguaLitMask !== undefined || String(d.visualKind || '').includes('bagua'),
      )
      const mask = baguaDebuff?.baguaLitMask ?? p?.baguaLitMask ?? 0
      let litCount = 0
      for (let b = 0; b < 8; b += 1) {
        if ((mask & (1 << b)) !== 0) litCount += 1
      }
      const debuffStacks = baguaDebuff?.stacks ?? litCount
      return {
        pose: p?.pose ?? '',
        clip: p?.activeAnimClip ?? 'none',
        seq: p?.activeAnimSeq ?? 0,
        act: s?.playerRenderer?.getHeroActiveAction?.() ?? '',
        x: Math.round((p?.x ?? 0) * 10) / 10,
        y: Math.round((p?.y ?? 0) * 10) / 10,
        mp: Math.round(p?.mp ?? 0),
        maxMp: Math.round(p?.maxMp ?? 0),
        sw: p?.floatingSwordCount ?? -1,
        bgMask: mask,
        bgCount: Math.max(litCount, debuffStacks),
      }
    })
    telemetry.push({ k, ...frameSample })
    seen.add(
      `${frameSample.pose}:${frameSample.clip}#${frameSample.seq}:sw=${frameSample.sw}:bg=${frameSample.bgCount}/8`,
    )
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
  return telemetry
}

async function bootAndUnlockAllVoDangKits(page) {
  page.setDefaultTimeout(90_000)
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 90_000 })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

  await page.evaluate((key) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    if (!coord) throw new Error('WorldScene coordinator missing')
    const now = Date.now()
    const p = coord.saveNow()
    p.savedAtMs = now
    p.slices.clock.lastSavedWallMs = now
    p.slices.clock.lastSettledAtMs = now
    if (p.slices.equipment) p.slices.equipment.silver = 5000
    p.slices.world.currentZoneId = 'sect_vo_dang'
    p.slices.world.position = { x: 2054, y: 1688 }
    p.slices.world.unlockedZoneIds = [
      'zone_starter_courtyard',
      'town_gia_hung',
      'road_so_cap_giang_nam',
      'sect_vo_dang',
    ]
    const res1 = coord.restoreAndSettle(p, now)
    if (!res1 || res1.restored !== true) {
      throw new Error(`restoreAndSettle(p) failed: ${JSON.stringify(res1?.errors ?? res1)}`)
    }
    coord.advanceSectTrial('vo_dang', 3)
    coord.enrollSect('vo_dang', undefined, 'wudang_thai_cuc_vo_chieu')
    coord.buyFromMerchant('shop_postnatal_weapon_chan_vo_sword', 'dojo_sword_1')
    coord.equipBagItem('dojo_sword_1')

    const p2 = coord.saveNow()
    p2.savedAtMs = now
    p2.slices.clock.lastSavedWallMs = now
    p2.slices.clock.lastSettledAtMs = now
    p2.slices.world.currentZoneId = 'zone_starter_courtyard'
    p2.slices.world.position = { x: 1848, y: 1380 }
    p2.slices.combat.autoCombatEnabled = false
    p2.slices.combat.autoCastBySlot = { auto: false, special: false, agile: false, ultimate: false }
    p2.slices.combat.equippedCombatKitId = 'wudang_thai_cuc_vo_chieu'
    if (p2.slices.progression) {
      for (const id of ['wudang_thai_cuc_vo_chieu', 'wudang_luong_nghi_hoa_kinh', 'wudang_chan_vo_that_tiet']) {
        if (!p2.slices.progression.ownedCombatHeartMethodIds.includes(id)) {
          p2.slices.progression.ownedCombatHeartMethodIds.push(id)
        }
        p2.slices.progression.combatTechniqueProgress[id] = { level: 5, nodeLevels: {} }
      }
    }
    p2.slices.player.baseStats = {
      strength: 135,
      dexterity: 145,
      intelligence: 180,
      attunement: 165,
      vitality: 240,
    }
    const res2 = coord.restoreAndSettle(p2, now)
    if (!res2 || res2.restored !== true) {
      throw new Error(`restoreAndSettle(p2) failed: ${JSON.stringify(res2?.errors ?? res2)}`)
    }
    const eqRes = coord.equipCombatBox('wudang_thai_cuc_vo_chieu')
    if (eqRes && eqRes.ok === false && eqRes.reason !== 'already_equipped') {
      throw new Error(`equipCombatBox failed: ${JSON.stringify(eqRes)}`)
    }
    window.localStorage.setItem(key, JSON.stringify(coord.saveNow()))
  }, SAVE_KEY)

  const t0 = Date.now()
  let readyOk = false
  while (Date.now() - t0 < 45_000) {
    readyOk = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const v = window.__HKH_DEBUG__?.getVfxStats?.() ?? s?.getVfxStats?.()
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      const hasDummy = snap?.enemies?.some((e) => e.templateId === 'moc_nhan_za001')
      return Boolean(
        s?.activeRenderedZoneId === 'zone_starter_courtyard' &&
          hasDummy &&
          s?.playerRenderer?.is3dCelActive?.() &&
          s?.playerRenderer?.getHeroActiveAction?.() === 'combat_idle_sword' &&
          v?.meshPackLoaded &&
          snap?.player?.equippedWeaponType === 'sword',
      )
    })
    if (readyOk) break
    await page.waitForTimeout(150)
  }
  if (!readyOk) {
    const diag = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      return {
        zone: s?.activeRenderedZoneId,
        cel: s?.playerRenderer?.is3dCelActive?.(),
        act: s?.playerRenderer?.getHeroActiveAction?.(),
        wp: snap?.player?.equippedWeaponType,
        enemies: snap?.enemies?.map((e) => e.templateId),
      }
    })
    throw new Error(`Dojo readiness timed out: ${JSON.stringify(diag)}`)
  }
  // Verify wp2005a_sword.glb has hydrated into floatingSwordHalo + chanVoVfx before starting captures.
  const wp2005aInit = await waitForSpiritSwordHydration(page, 15_000)
  console.log('[DOJO WP2005A HYDRATION]', JSON.stringify(wp2005aInit))
}

async function waitForSpiritSwordHydration(page, timeoutMs = 15_000) {
  const t0 = Date.now()
  let status = { haloFound: false, haloHydrated: false, chanVoFound: false, chanVoHydrated: false }
  while (Date.now() - t0 < timeoutMs) {
    status = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const actorLayer = s?.playerRenderer?.actorLayer ?? s?.actorLayer
      const heroGroup = s?.playerRenderer?.silhouetteSprite?.parent ?? actorLayer?.root?.children?.[0]
      const haloRoot =
        actorLayer?.getFloatingSwordHalo?.()?.root ??
        heroGroup?.getObjectByName?.('WS3D_FloatingSwordHalo') ??
        null
      const pivots = haloRoot?.children ?? []
      const haloHydrated =
        pivots.length >= 6 &&
        pivots.every((pivot) => (pivot?.children?.length ?? 0) >= 2 && pivot?.children?.[0]?.visible === false)
      const scene = heroGroup?.parent?.parent
      const chanVoRoot = scene?.getObjectByName?.('WS3D_VoDangChanVoVfx') ?? null
      const boltSample = chanVoRoot?.children?.[1] ?? null
      const chanVoHydrated = Boolean(
        boltSample && (boltSample.children?.length ?? 0) >= 3 && boltSample.children?.[1]?.visible === false,
      )
      return {
        haloFound: Boolean(haloRoot),
        haloHydrated,
        chanVoFound: Boolean(chanVoRoot),
        chanVoHydrated,
      }
    })
    if (status.haloHydrated && status.chanVoHydrated) break
    await page.waitForTimeout(100)
  }
  if (!status.haloHydrated || !status.chanVoHydrated) {
    throw new Error(`wp2005a_sword hydration timed out: ${JSON.stringify(status)}`)
  }
  // Allow 400ms settle so wp2005a_sword clones finish attaching to both floatingSwordHalo and chanVoVfx on Frame 0.
  await page.waitForTimeout(400)
  return status
}

async function switchKitAndResetArena(page, opts) {
  const {
    kitId,
    needSword,
    hx,
    hy,
    dummyX = 1932,
    dummyY = 1380,
    aimAngleRad = 0,
    facing = 'east',
    camYaw = 0,
    camPitch = 20.5,
    camDist = 21.5,
    selectDummy = true,
  } = opts
  await page.evaluate(
    ([targetKit, useSword, x, y, dx, dy, aimRad, facingDir, yaw, pitch, dist, sel]) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      const rt = coord?.combatRuntime
      if (!coord || !rt) return

      coord.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
      const snap0 = coord.getSnapshot()
      if (useSword && snap0.player.equippedWeaponType !== 'sword') {
        coord.equipBagItem('dojo_sword_1')
      } else if (!useSword && snap0.player.equippedWeaponType !== 'fist') {
        coord.unequipEquipmentSlot('weapon')
      }
      const eq = coord.equipCombatBox(targetKit)
      if (eq && eq.ok === false && eq.reason !== 'already_equipped') {
        throw new Error(`equipCombatBox(${targetKit}) failed: ${JSON.stringify(eq)}`)
      }

      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(yaw, pitch, dist)
      if (rt.hitPipeline) rt.hitPipeline.setRandomSource(() => 0.25)

      rt.projectiles?.reset?.()
      rt.groundZones?.reset?.()
      rt.timedStatuses?.reset?.()
      rt.comboSystem?.reset?.()
      rt.reactionAdapter?.reset?.()
      rt.vitalTracker?.reset?.()
      rt.baguaTracker?.reset?.()
      if (Array.isArray(rt.pendingMultiHitStages)) rt.pendingMultiHitStages.length = 0

      for (const e of rt.enemies) {
        rt.timedStatuses?.clearOutOfCombatDebuffs?.(e, rt.hitPipeline.vitals)
        rt.baguaTracker?.clearTarget?.(e.id)
        if (!e.spawnSpec.isImmortalDummy) {
          e.position.x = 2600
          e.position.y = 1100
          e.homePosition.x = 2600
          e.homePosition.y = 1100
          e.basicCooldownRemainingSec = 99
          e.actorState = 'idle'
          e.isMoving = false
        } else {
          e.position.x = dx
          e.position.y = dy
          e.homePosition.x = dx
          e.homePosition.y = dy
          e.dummyOutOfCombatSec = 0
          e.combatEntity.unreducedMaxHp = 8000
          e.combatEntity.maxHp = 8000
          e.combatEntity.currentHp = 8000
          e.actorState = 'idle'
        }
      }

      const p = rt.playerActor
      if (p) {
        p.position.x = x
        p.position.y = y
        p.aimAngleRad = aimRad
        p.facing = facingDir
        p.isMoving = false
        p.isResting = false
        p.moveDirX = 0
        p.moveDirY = 0
        p.moveTargetPoint = null
        p.pendingReturnOrigin = null
        p.castOriginAnchor = null
        p.activeAnimClip = null
        p.activeAnimStartOffsetSec = 0
        p.attackPoseRemainingSec = 0
        p.parryWindowRemainingSec = 0
        p.parryElapsedSec = 0
        p.uninterruptibleAnimRemainingSec = 0
        p.iFrameRemainingSec = 0
        for (const slot of ['auto', 'special', 'agile', 'ultimate']) {
          p.cooldownBySlot.set(slot, 0)
          const ch = p.chargesBySlot?.get(slot)
          if (ch) {
            ch.charges = ch.maxCharges
            ch.rechargeRemainingSec = 0
          }
        }
        rt.hitPipeline.vitals.restoreFullHp(p.combatEntity, 'dojo_reset')
        p.combatEntity.currentMp = p.combatEntity.maxMp
      }

      const snap = coord.getSnapshot()
      const dummy = snap.enemies.find((e) => e.templateId === 'moc_nhan_za001')
      if (sel && dummy) coord.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: false })
      else coord.dispatchCommand({ kind: 'clear_target' })

      // Step 1 minimal frame so passive specs, charges, and camera sync with the newly equipped kit, then re-pin pose.
      coord.stepFrame(16)
      if (p) {
        p.position.x = x
        p.position.y = y
        p.aimAngleRad = aimRad
        p.facing = facingDir
        p.combatEntity.currentMp = p.combatEntity.maxMp
      }

      // Strictly cull ONLY distant WS3D_ProtoWutong_StaticActors & relay markers; NEVER mutate WS3D_ProtoWutong_Instanced.
      const heroGroup = s?.playerRenderer?.silhouetteSprite?.parent
      const scene = heroGroup?.parent?.parent
      if (scene && !window.__DOJO_CULLED__) {
        window.__DOJO_CULLED__ = true
        const cx = 3.2
        const cz = 19.4
        scene.traverse((obj) => {
          if (obj.userData?.interactiveKind === 'relay') obj.visible = false
          if (obj.name === 'WS3D_ProtoWutong_StaticActors') {
            for (const child of obj.children) {
              if (Math.hypot(child.position.x - cx, child.position.z - cz) > 26) child.visible = false
            }
          }
        })
      }
    },
    [kitId, needSword, hx, hy, dummyX, dummyY, aimAngleRad, facing, camYaw, camPitch, camDist, selectDummy],
  )
  if (kitId === 'wudang_chan_vo_that_tiet' || kitId === 'wudang_luong_nghi_hoa_kinh') {
    await waitForSpiritSwordHydration(page, 10_000)
    await page.evaluate(
      ([x, y, dx, dy, aimRad, facingDir]) => {
        const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
        const rt = coord?.combatRuntime
        const p = rt?.playerActor
        const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
        if (dummy) {
          dummy.position.x = dx
          dummy.position.y = dy
          dummy.homePosition.x = dx
          dummy.homePosition.y = dy
          dummy.dummyOutOfCombatSec = 0
        }
        if (p) {
          p.position.x = x
          p.position.y = y
          p.aimAngleRad = aimRad
          p.facing = facingDir
          p.combatEntity.currentMp = p.combatEntity.maxMp
          for (const slot of ['auto', 'special', 'agile', 'ultimate']) {
            p.cooldownBySlot.set(slot, 0)
          }
        }
      },
      [hx, hy, dummyX, dummyY, aimAngleRad, facing],
    )
  } else {
    await page.waitForTimeout(180)
  }
}

async function prepareKiemChiExactStageMp(page, desiredStages) {
  return page.evaluate((targetN) => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    const coord = s?.initData?.coordinator
    const rt = coord?.combatRuntime
    const p = rt?.playerActor
    if (!coord || !rt || !p) throw new Error('Missing combatRuntime for Kiem Chi MP setup')

    const dummy = rt.enemies.find((e) => e.spawnSpec.isImmortalDummy)
    rt.baguaTracker?.reset?.()
    if (dummy) rt.baguaTracker?.clearTarget?.(dummy.id)

    const combatSlice = coord.saveNow().slices.combat
    const activeSkills = rt.getActiveSkillsBySlot(combatSlice)
    rt.baguaTracker?.syncPassiveSpecs?.(activeSkills)

    const autoSkill = activeSkills?.auto
    const mSpec = autoSkill?.mpScaledMultiStageSpec
    if (!mSpec) throw new Error('Missing mpScaledMultiStageSpec on active auto skill')

    const minS = mSpec.minStages ?? 1
    const maxS = mSpec.maxStages ?? 6
    const threshold = Math.max(1, mSpec.mpThresholdPerExtraStage ?? 14)
    const extraCost = Math.max(0, mSpec.mpCostPerExtraStage ?? 5)
    const baseCost = Math.max(0, autoSkill.mpCost ?? 0)
    const extraNeeded = Math.max(0, Math.min(maxS, targetN) - minS)

    const minPost = Math.max(extraNeeded * threshold, extraNeeded * extraCost)
    const maxPost = targetN >= maxS ? minPost + threshold : (extraNeeded + 1) * threshold - 1
    const chosenPost =
      targetN >= maxS
        ? Math.max(minPost + Math.ceil(threshold * 0.5), extraNeeded * extraCost + 10)
        : Math.min(maxPost, minPost + Math.max(1, Math.floor((maxPost - minPost) * 0.45)))

    let exactMp = baseCost + chosenPost
    p.combatEntity.maxMp = Math.max(180, exactMp + 60, p.combatEntity.maxMp)
    p.combatEntity.currentMp = exactMp
    p.cooldownBySlot.set('auto', 0)

    // Verify snapshot floatingSwordCount matches targetN; scan if spec formula was customized.
    let snap = coord.getSnapshot()
    if (snap.player.floatingSwordCount !== targetN) {
      const minRequiredTotal = baseCost + extraNeeded * extraCost
      for (let cand = minRequiredTotal; cand <= p.combatEntity.maxMp; cand += 1) {
        p.combatEntity.currentMp = cand
        snap = coord.getSnapshot()
        if (snap.player.floatingSwordCount === targetN) {
          exactMp = cand
          break
        }
      }
    }

    // Settle for 14 deterministic 32ms steps (448ms > 260ms needed for 6th wp2005a sword materialize01 = 1.0)
    // while pinning exactMp so floatingSwordCount === N is 100% materialized in combat_idle_kiem_chi on Frame 0.
    window.__SET_MANUAL_RAF__(true)
    for (let step = 0; step < 14; step += 1) {
      p.combatEntity.currentMp = exactMp
      if (dummy) dummy.dummyOutOfCombatSec = 0
      window.__STEP_EXACT__(1, 32)
    }
    p.combatEntity.currentMp = exactMp
    const finalSnap = coord.getSnapshot()
    const heroGroup = s?.playerRenderer?.silhouetteSprite?.parent
    const haloRoot = heroGroup?.getObjectByName?.('WS3D_FloatingSwordHalo') ?? null
    const pivots = haloRoot?.children ?? []
    const visibleHaloSwords = pivots.filter((pv) => pv?.visible).length
    const haloHydrated =
      pivots.length >= 6 &&
      pivots.every((pv) => (pv?.children?.length ?? 0) >= 2 && pv?.children?.[0]?.visible === false)
    window.__SET_MANUAL_RAF__(false)
    return {
      desiredStages: targetN,
      exactMp,
      maxMp: p.combatEntity.maxMp,
      floatingSwordCount: finalSnap.player.floatingSwordCount,
      visibleHaloSwords,
      haloHydrated,
      heroAction: s?.playerRenderer?.getHeroActiveAction?.(),
      mSpec,
    }
  }, desiredStages)
}

async function main() {
  const landscapePath = path.join(REPO_ROOT, 'public/assets/ws3d/proto_wutong/landscape.glb')
  if (!fs.existsSync(landscapePath)) {
    throw new Error(`Missing 3D landscape asset: ${landscapePath}`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(LIVE_OUT_DIR, { recursive: true })

  const launchArgs = USE_GPU
    ? ['--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=gl', '--disable-dev-shm-usage']
    : [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--disable-dev-shm-usage',
      ]

  const browser = await chromium.launch({ headless: true, args: launchArgs })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(RAF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on('crash', () => console.error('[PAGE CRASHED]'))
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    const t = m.text()
    if (m.type() === 'error' && !t.includes('ws://127.0.0.1:5173') && !t.includes('[vite]')) {
      errors.push(`console.error: ${t}`)
    }
  })

  try {
    await bootAndUnlockAllVoDangKits(page)

    // =========================================================================
    // KIT #1: THAI CUC VO CHIEU (wudang_thai_cuc_vo_chieu, wp2001a)
    // =========================================================================
    if (shouldRun('1', 'vd1_v2_lac_anh_2casts', 62)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_thai_cuc_vo_chieu',
        needSword: true,
        hx: 1848,
        hy: 1368,
        aimAngleRad: Math.atan2(1380 - 1368, 1932 - 1848),
        facing: 'east',
        camYaw: 34,
        camPitch: 22.0,
        camDist: 22.0,
        selectDummy: true,
      })
      const tel1 = await captureClip(
        page,
        'vd1_v2_lac_anh_2casts',
        62,
        { x: 240, y: 110, width: 800, height: 480 },
        async (k) => {
          if (k === 1 || k === 28) {
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const p = coord?.combatRuntime?.playerActor
              if (p) p.cooldownBySlot.set('auto', 0)
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1932, y: 1380 } })
            })
          }
          if (k === 15) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd1_v2_peak_lac_anh_cast1.png'),
              animations: 'allow',
            })
          }
          if (k === 42) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd1_v2_peak_lac_anh_cast2.png'),
              animations: 'allow',
            })
          }
        },
      )
      const cast1Frames = tel1.filter((t) => t.k >= 1 && t.k <= 26 && t.clip !== 'none')
      const cast2Frames = tel1.filter((t) => t.k >= 28 && t.k <= 54 && t.clip !== 'none')
      console.log(
        '[VD1 LAC ANH 2-CAST TELEMETRY]',
        JSON.stringify({
          cast1Start: tel1[1],
          cast1EndBeforeCast2: tel1[27],
          cast2Start: tel1[28],
          cast1Seqs: [...new Set(cast1Frames.map((f) => `${f.clip}#${f.seq}`))],
          cast2Seqs: [...new Set(cast2Frames.map((f) => `${f.clip}#${f.seq}`))],
        }),
      )
    }

    if (shouldRun('1', 'vd1_v2_luu_van_tu_phuong', 54)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_thai_cuc_vo_chieu',
        needSword: true,
        hx: 1854,
        hy: 1380,
        camPitch: 23.0,
        camDist: 24.5,
        selectDummy: true,
      })
      await captureClip(
        page,
        'vd1_v2_luu_van_tu_phuong',
        54,
        { x: 195, y: 100, width: 890, height: 510 },
        async (k) => {
          if (k === 0) {
            // Open 4-quadrant Grand Array under Dummy so [3] E Luu Van flank dashes pop all 4 quadrants -> Tu Phuong Quy Nhat!
            await page.evaluate(() => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (dummy && rt?.activeVitalSpec) {
                rt.vitalTracker?.activateGrandArrayOnTarget?.(dummy, rt.activeVitalSpec)
              }
            })
          }
          if (k === 2) {
            // Dash #1 from West (1854, 1380) across Dummy to East (2010, 1380) -> pops West quadrant
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 2010, y: 1380 } })
            })
          }
          if (k === 12) {
            // Dash #2 from East toward North-West flank -> pops East quadrant
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const p = coord?.combatRuntime?.playerActor
              if (p) {
                p.cooldownBySlot.set('agile', 0)
                const ch = p.chargesBySlot?.get('agile')
                if (ch) ch.charges = ch.maxCharges
              }
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1945, y: 1325 } })
            })
          }
          if (k === 22) {
            // Dash #3 from North across Dummy to South -> pops North quadrant
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const p = coord?.combatRuntime?.playerActor
              if (p) {
                p.cooldownBySlot.set('agile', 0)
                const ch = p.chargesBySlot?.get('agile')
                if (ch) ch.charges = ch.maxCharges
              }
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1932, y: 1455 } })
            })
          }
          if (k === 32) {
            // Dash #4 from South through Dummy -> pops final South quadrant -> detonates Tu Phuong Quy Nhat grand Taiji!
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const p = coord?.combatRuntime?.playerActor
              if (p) {
                p.cooldownBySlot.set('agile', 0)
                const ch = p.chargesBySlot?.get('agile')
                if (ch) ch.charges = ch.maxCharges
              }
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 1932, y: 1310 } })
            })
          }
        },
      )
    }

    // =========================================================================
    // KIT #2: LUONG NGHI HOA KINH (wudang_luong_nghi_hoa_kinh - FIST)
    // =========================================================================
    if (shouldRun('2', 'vd2_v2_normal_parry_du_long', 40)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_luong_nghi_hoa_kinh',
        needSword: false,
        hx: 1836,
        hy: 1380,
        dummyX: 1894,
        dummyY: 1380,
        aimAngleRad: 0,
        facing: 'east',
        camPitch: 21.0,
        camDist: 21.5,
        selectDummy: true,
      })
      await page.evaluate(() => {
        const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
        const now = Date.now()
        const p = coord?.saveNow?.()
        if (p?.slices?.progression?.combatTechniqueProgress?.wudang_luong_nghi_hoa_kinh) {
          p.slices.progression.combatTechniqueProgress.wudang_luong_nghi_hoa_kinh.level = 1
          p.savedAtMs = now
          p.slices.clock.lastSavedWallMs = now
          p.slices.clock.lastSettledAtMs = now
          coord.restoreAndSettle(p, now)
        }
        const rt = coord?.combatRuntime
        const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
        const pl = rt?.playerActor
        if (dummy) {
          dummy.position.x = 1894
          dummy.position.y = 1380
          dummy.homePosition.x = 1894
          dummy.homePosition.y = 1380
          dummy.dummyOutOfCombatSec = 0
          dummy.actorState = 'idle'
        }
        if (pl) {
          pl.position.x = 1836
          pl.position.y = 1380
          pl.aimAngleRad = 0
          pl.facing = 'east'
        }
      })
      const telDuLong = await captureClip(
        page,
        'vd2_v2_normal_parry_du_long',
        40,
        { x: 215, y: 105, width: 850, height: 495 },
        async (k) => {
          if (k === 1) {
            // Trigger Normal Parry (strike lands just AFTER perfectWindowSec -> 1.50s budget HL-Q5 Du Long Chuong @ 60Hz Hero interpolation).
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              if (!coord || !rt) return
              if (rt.hitPipeline) rt.hitPipeline.setRandomSource(() => 0.2)
              const combatSlice = coord.saveNow().slices.combat
              const perfWin =
                rt.getActiveSkillsBySlot(combatSlice)?.auto?.extendedParryCounterSpec?.perfectWindowSec ?? 0.25
              const dummy = rt.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (dummy && rt.baguaTracker) {
                dummy.position.x = 1894
                dummy.position.y = 1380
                rt.baguaTracker.yinYangMarks?.clear?.()
                const cd = Math.max(0.02, perfWin + 0.08 - 0.27)
                rt.baguaTracker.tauntedEnemies.set(dummy.id, {
                  remainingSec: 2.0,
                  dummyStrikeCooldownSec: cd,
                  dummyWindupElapsedSec: 0,
                })
              }
              coord.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1894, y: 1380 } })
            })
          }
          if (k === 9) {
            await page.evaluate(() => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              rt?.baguaTracker?.tauntedEnemies?.clear?.()
            })
          }
          if (k === 14) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v8_peak_du_long_ghosts.png'),
              animations: 'allow',
            })
          }
          if (k === 22) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v8_peak_du_long_burst.png'),
              animations: 'allow',
            })
          }
        },
      )
      console.log(
        '[VD2 NORMAL PARRY DU LONG TELEMETRY]',
        JSON.stringify({
          clipsSeen: [...new Set(telDuLong.map((t) => t.clip))],
          endPose: telDuLong[telDuLong.length - 1],
        }),
      )
    }

    if (shouldRun('2', 'vd2_v2_perfect_parry_du_than', 38)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_luong_nghi_hoa_kinh',
        needSword: false,
        hx: 1836,
        hy: 1380,
        dummyX: 1894,
        dummyY: 1380,
        aimAngleRad: 0,
        facing: 'east',
        camPitch: 21.0,
        camDist: 22.0,
        selectDummy: true,
      })
      await page.evaluate(() => {
        const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
        const now = Date.now()
        const p = coord?.saveNow?.()
        if (p?.slices?.progression?.combatTechniqueProgress?.wudang_luong_nghi_hoa_kinh) {
          p.slices.progression.combatTechniqueProgress.wudang_luong_nghi_hoa_kinh.level = 1
          p.savedAtMs = now
          p.slices.clock.lastSavedWallMs = now
          p.slices.clock.lastSettledAtMs = now
          coord.restoreAndSettle(p, now)
        }
        const rt = coord?.combatRuntime
        const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
        const pl = rt?.playerActor
        if (dummy) {
          dummy.position.x = 1894
          dummy.position.y = 1380
          dummy.homePosition.x = 1894
          dummy.homePosition.y = 1380
          dummy.dummyOutOfCombatSec = 0
          dummy.actorState = 'idle'
        }
        if (pl) {
          pl.position.x = 1836
          pl.position.y = 1380
          pl.aimAngleRad = 0
          pl.facing = 'east'
        }
      })
      const telDuThan = await captureClip(
        page,
        'vd2_v2_perfect_parry_du_than',
        38,
        { x: 205, y: 100, width: 870, height: 505 },
        async (k) => {
          if (k === 1) {
            // Trigger Perfect Parry (< perfectWindowSec) -> 1.48s budget HL-Q6 Du Than Chuong @ 60Hz Hero interpolation:
            // Translucent Hero afterimage crouched at front 1836, Hero clears +1.56m COMPLETELY BEHIND Dummy (1894), 3 parabolic palm-cone strikes!
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              if (!coord || !rt) return
              if (rt.hitPipeline) rt.hitPipeline.setRandomSource(() => 0.8)
              const dummy = rt.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (dummy && rt.baguaTracker) {
                dummy.position.x = 1894
                dummy.position.y = 1380
                dummy.homePosition.x = 1894
                dummy.homePosition.y = 1380
                rt.baguaTracker.yinYangMarks?.clear?.()
                rt.baguaTracker.tauntedEnemies.set(dummy.id, {
                  remainingSec: 2.0,
                  dummyStrikeCooldownSec: 0.01,
                  dummyWindupElapsedSec: 0.18,
                })
              }
              coord.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1894, y: 1380 } })
            })
          }
          if (k === 6) {
            await page.evaluate(() => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              rt?.baguaTracker?.tauntedEnemies?.clear?.()
            })
          }
          if (k === 8) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v8_peak_du_than_ghosts.png'),
              animations: 'allow',
            })
          }
          if (k === 16) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v8_peak_du_than_cone.png'),
              animations: 'allow',
            })
          }
        },
      )
      await page.evaluate(() => {
        const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
        const now = Date.now()
        const p = coord?.saveNow?.()
        if (p?.slices?.progression?.combatTechniqueProgress?.wudang_luong_nghi_hoa_kinh) {
          p.slices.progression.combatTechniqueProgress.wudang_luong_nghi_hoa_kinh.level = 5
          p.savedAtMs = now
          p.slices.clock.lastSavedWallMs = now
          p.slices.clock.lastSettledAtMs = now
          coord.restoreAndSettle(p, now)
        }
      })
      console.log(
        '[VD2 PERFECT PARRY DU THAN TELEMETRY]',
        JSON.stringify({
          clipsSeen: [...new Set(telDuThan.map((t) => t.clip))],
          endPose: telDuThan[telDuThan.length - 1],
        }),
      )
    }

    if (shouldRun('2', 'vd2_v2_di_hoa_orig6a', 46)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_luong_nghi_hoa_kinh',
        needSword: false,
        hx: 1836,
        hy: 1380,
        dummyX: 1894,
        dummyY: 1380,
        aimAngleRad: 0,
        facing: 'east',
        camPitch: 21.5,
        camDist: 22.8,
        selectDummy: true,
      })
      await captureClip(
        page,
        'vd2_v2_di_hoa_orig6a',
        46,
        { x: 210, y: 95, width: 860, height: 505 },
        async (k) => {
          if (k === 2) {
            // [2] W Di Hoa Khieu Khich (1:1 ORIG-6A: wide concentric slate-gold vortex -> billowing cel-gold cloud + tall vertical sunburst rays!)
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              rt?.baguaTracker?.yinYangMarks?.clear?.()
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: 1894, y: 1380 } })
            })
          }
          if (k >= 3 && k <= 30) {
            // Keep Dummy calm across contactFrame 31 @ 28 FPS (~k=20) so Hero completes clean ORIG-6A sunburst uninterrupted.
            await page.evaluate(() => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              const t = dummy ? rt?.baguaTracker?.tauntedEnemies?.get?.(dummy.id) : null
              if (t) {
                t.dummyStrikeCooldownSec = 99
                t.dummyWindupElapsedSec = 0
              }
            })
          }
          if (k === 11) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v7_peak_di_hoa_vortex.png'),
              animations: 'allow',
            })
          }
          if (k === 22) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v7_peak_di_hoa_burst.png'),
              animations: 'allow',
            })
          }
          if (k === 32) {
            await page.evaluate(() => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (dummy && rt?.baguaTracker?.yinYangMarks && !rt.baguaTracker.yinYangMarks.has(dummy.id)) {
                rt.baguaTracker.yinYangMarks.set(dummy.id, { yinLit: true, yangLit: false })
              }
            })
          }
        },
      )
    }

    if (shouldRun('2', 'vd2_v2_bagua_8quai_da_ty', 56)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_luong_nghi_hoa_kinh',
        needSword: false,
        hx: 1856,
        hy: 1380,
        camPitch: 24.5,
        camDist: 25.0,
        selectDummy: true,
      })
      await captureClip(
        page,
        'vd2_v2_bagua_8quai_da_ty',
        56,
        { x: 190, y: 95, width: 900, height: 520 },
        async (k) => {
          if (k === 2) {
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              let flip = 0
              if (rt?.hitPipeline) {
                rt.hitPipeline.setRandomSource(() => {
                  flip += 1
                  return flip % 2 === 0 ? 0.2 : 0.8
                })
              }
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'ultimate', aimPoint: { x: 1932, y: 1380 } })
            })
          }
          if (k === 22) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd2_v2_peak_bagua_8quai.png'),
              animations: 'allow',
            })
          }
        },
      )
    }

    // =========================================================================
    // KIT #3A: CHAN VO THAT TIET - INTERACTIVE 1..6 HIT SELECTOR (wp2005a on back)
    // =========================================================================
    const KC1_CLIPS = [
      { stages: 1, name: 'vd3_v2_kc1_hit1', frames: 30 },
      { stages: 2, name: 'vd3_v2_kc1_hit2', frames: 36 },
      { stages: 3, name: 'vd3_v2_kc1_hit3', frames: 42 },
      { stages: 4, name: 'vd3_v2_kc1_hit4', frames: 48 },
      { stages: 5, name: 'vd3_v2_kc1_hit5', frames: 54 },
      { stages: 6, name: 'vd3_v2_kc1_hit6', frames: 62 },
    ]

    for (const spec of KC1_CLIPS) {
      if (!shouldRun('3a', spec.name, spec.frames)) continue
      await switchKitAndResetArena(page, {
        kitId: 'wudang_chan_vo_that_tiet',
        needSword: true,
        hx: 1824,
        hy: 1380,
        camYaw: 14,
        camPitch: 21.0,
        camDist: 21.8,
        selectDummy: true,
      })
      const prep = await prepareKiemChiExactStageMp(page, spec.stages)
      console.log(`[VD3 KC1 PREP ${spec.name}]`, JSON.stringify(prep))

      const telKc = await captureClip(
        page,
        spec.name,
        spec.frames,
        { x: 205, y: 105, width: 870, height: 500 },
        async (k) => {
          if (k <= 2) {
            // Keep MP pinned to exactMp across initial idle frames so floatingSwordCount === N stays exact until cast!
            await page.evaluate((exactMp) => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              if (rt?.playerActor) rt.playerActor.combatEntity.currentMp = exactMp
            }, prep.exactMp)
          }
          if (k === 3) {
            await page.evaluate((exactMp) => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              if (rt?.playerActor) {
                rt.playerActor.combatEntity.currentMp = exactMp
                rt.playerActor.cooldownBySlot.set('auto', 0)
              }
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1932, y: 1380 } })
            }, prep.exactMp)
          }
        },
        { settleSteps: 0 },
      )
      console.log(
        `[VD3 KC1 TELEMETRY ${spec.name}]`,
        JSON.stringify({
          swordCounts: [...new Set(telKc.map((t) => t.sw))],
          baguaCounts: [...new Set(telKc.map((t) => t.bgCount))],
          endAction: telKc[telKc.length - 1]?.act,
        }),
      )
    }

    // =========================================================================
    // KIT #3B: CHAN VO THAT TIET - SEPARATE W, E, R CLIPS
    // =========================================================================
    if (shouldRun('3b', 'vd3_v2_w_that_tinh_prison', 60)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_chan_vo_that_tiet',
        needSword: true,
        hx: 1835,
        hy: 1380,
        camPitch: 27.5,
        camDist: 23.0,
        selectDummy: true,
      })
      const telW = await captureClip(
        page,
        'vd3_v2_w_that_tinh_prison',
        60,
        { x: 195, y: 95, width: 890, height: 520 },
        async (k) => {
          if (k === 1) {
            // ONLY [2] W (KC-6 spin) -> 7-Star Big Dipper Prison -> sequential 7 swords (#1 -> #7 over 2.66s) + DoT + 1/8 -> 7/8 foot Bagua!
            await page.evaluate(() => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: 1932, y: 1380 } })
            })
          }
          if (k === 48) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd3_v2_peak_that_tinh_7swords.png'),
              animations: 'allow',
            })
          }
        },
      )
      console.log(
        '[VD3 W THAT TINH TELEMETRY]',
        JSON.stringify({
          baguaProgression: [...new Set(telW.map((t) => t.bgCount))],
        }),
      )
    }

    if (shouldRun('3b', 'vd3_v2_e_dap_hac_backleap', 34)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_chan_vo_that_tiet',
        needSword: true,
        hx: 1850,
        hy: 1380,
        aimAngleRad: Math.PI,
        facing: 'west',
        camPitch: 22.5,
        camDist: 25.5,
        selectDummy: false,
      })
      const openOrigin = await page.evaluate(() => {
        const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
        const cw = rt?.collisionWorld
        if (!cw || !rt) return { x: 1735, y: 1440, dist: 138 }
        let best = { x: 1735, y: 1440, dist: 0, score: 1e9 }
        for (let y = 1360; y <= 1480; y += 20) {
          for (let x = 1660; x <= 1815; x += 25) {
            if (cw.isPointBlocked(x, y, 16)) continue
            const sw = cw.sweepDashStrike({ x, y }, 0, 138, 0, true, [], 14)
            if (sw.distanceTraveledPx >= 132) {
              const score = Math.hypot(x - 1805, y - 1380)
              if (score < best.score) best = { x, y, dist: sw.distanceTraveledPx, score }
            }
          }
        }
        const dummy = rt.enemies.find((e) => e.spawnSpec.isImmortalDummy)
        if (dummy) {
          dummy.position.x = best.x - 58
          dummy.position.y = best.y
          rt.selectedTargetId = dummy.id
        }
        rt.playerActor.position.x = best.x
        rt.playerActor.position.y = best.y
        rt.playerActor.aimAngleRad = Math.PI
        rt.playerActor.facing = 'west'
        return best
      })
      console.log('[VD3 E OPEN ORIGIN FOUND]', JSON.stringify(openOrigin))
      const telE = await captureClip(
        page,
        'vd3_v2_e_dap_hac_backleap',
        34,
        { x: 165, y: 95, width: 950, height: 530 },
        async (k) => {
          if (k === 0 || k === 1) {
            await page.evaluate(([ox, oy]) => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              const p = rt?.playerActor
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (dummy && rt) {
                dummy.position.x = ox - 58
                dummy.position.y = oy
                rt.selectedTargetId = dummy.id
              }
              if (p) {
                p.position.x = ox
                p.position.y = oy
                p.aimAngleRad = Math.PI
                p.facing = 'west'
              }
            }, [openOrigin.x, openOrigin.y])
          }
          if (k === 2) {
            // Cast [3] E facing West at Dummy (ox - 58, oy) -> leaps full ~138px backward East (ox + 138)!
            await page.evaluate(([ox, oy]) => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: ox - 58, y: oy } })
            }, [openOrigin.x, openOrigin.y])
          }
        },
      )
      const startX = telE[1]?.x ?? openOrigin.x
      const endX = telE[telE.length - 1]?.x ?? startX
      const deltaX = Number((endX - startX).toFixed(1))
      console.log(
        '[VD3 E DAP HAC BACKLEAP TELEMETRY]',
        JSON.stringify({ startX, endX, deltaX }),
      )
      if (deltaX < 95) {
        throw new Error(`Dap Hac backleap distance assertion failed: startX=${startX}, endX=${endX}, deltaX=${deltaX} (< 95px)`)
      }
    }

    if (shouldRun('3b', 'vd3_v2_r_target_bagua_8hit_dai_kiem', 52)) {
      await switchKitAndResetArena(page, {
        kitId: 'wudang_chan_vo_that_tiet',
        needSword: true,
        hx: 1835,
        hy: 1380,
        camYaw: 8,
        camPitch: 22.5,
        camDist: 24.5,
        selectDummy: true,
      })

      // Pre-seed Dummy with 5/8 target-foot Bagua hits via a genuine 5-stage [1] cast before recording,
      // then lower Hero MP to ~18% (exact 3-stage threshold out of ~190 MaxMP) so 5/8 -> 6/8 -> 7/8 -> 8/8
      // triggers Bac Dau Dai Kiem sky plunge onto Dummy + visible +45% MaxMP refill!
      const prepR = await page.evaluate(() => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        const coord = s?.initData?.coordinator
        const rt = coord?.combatRuntime
        const p = rt?.playerActor
        const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
        if (!coord || !rt || !p || !dummy) throw new Error('Missing runtime for R 8/8 Bagua setup')

        const combatSlice = coord.saveNow().slices.combat
        const activeSkills = rt.getActiveSkillsBySlot(combatSlice)
        rt.baguaTracker?.syncPassiveSpecs?.(activeSkills)
        rt.baguaTracker?.targetBaguaMasks?.set?.(dummy.id, 0b00011111)

        // Compute exact 3-stage MP threshold and scale maxMp so currentMp is ~18-20% of maxMp.
        const autoSkill = activeSkills?.auto
        const mSpec = autoSkill?.mpScaledMultiStageSpec
        const threshold = Math.max(1, mSpec?.mpThresholdPerExtraStage ?? 14)
        const extraCost = Math.max(0, mSpec?.mpCostPerExtraStage ?? 5)
        const baseCost = Math.max(0, autoSkill?.mpCost ?? 0)
        const extraNeeded = 3 - (mSpec?.minStages ?? 1)
        const minPost = Math.max(extraNeeded * threshold, extraNeeded * extraCost)
        const maxPost = (extraNeeded + 1) * threshold - 1
        const mp3 = baseCost + Math.min(maxPost, minPost + Math.max(1, Math.floor((maxPost - minPost) * 0.4)))

        p.combatEntity.maxMp = Math.max(185, Math.round(mp3 / 0.18))
        p.combatEntity.currentMp = mp3
        p.cooldownBySlot.set('auto', 0)
        dummy.dummyOutOfCombatSec = 0
        const snap = coord.getSnapshot()
        return {
          mp3,
          maxMp: p.combatEntity.maxMp,
          floatingSwordsBeforeCast: snap.player.floatingSwordCount,
          dummyDebuffsBeforeCast: snap.enemies.find((e) => e.templateId === 'moc_nhan_za001')?.activeDebuffs ?? [],
        }
      })
      console.log('[VD3 R 8/8 BAGUA PREP]', JSON.stringify(prepR))

      const telR = await captureClip(
        page,
        'vd3_v2_r_target_bagua_8hit_dai_kiem',
        52,
        { x: 185, y: 90, width: 910, height: 530 },
        async (k) => {
          if (k <= 1) {
            await page.evaluate((mp3) => {
              const rt = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.combatRuntime
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (rt?.playerActor) rt.playerActor.combatEntity.currentMp = mp3
              if (dummy) dummy.dummyOutOfCombatSec = 0
            }, prepR.mp3)
          }
          if (k === 2) {
            await page.evaluate((mp3) => {
              const coord = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator
              const rt = coord?.combatRuntime
              const dummy = rt?.enemies?.find((e) => e.spawnSpec.isImmortalDummy)
              if (rt?.playerActor) {
                rt.playerActor.combatEntity.currentMp = mp3
                rt.playerActor.cooldownBySlot.set('auto', 0)
              }
              if (dummy) dummy.dummyOutOfCombatSec = 0
              coord?.dispatchCommand?.({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1932, y: 1380 } })
            }, prepR.mp3)
          }
          if (k === 20) {
            await page.screenshot({
              path: path.join(LIVE_OUT_DIR, 'vd3_v2_peak_bac_dau_dai_kiem.png'),
              animations: 'allow',
            })
          }
        },
        { settleSteps: 0 },
      )
      const minMp = Math.min(...telR.map((t) => t.mp))
      const endMp = telR[telR.length - 1]?.mp ?? 0
      console.log(
        '[VD3 R 8/8 BAGUA TELEMETRY]',
        JSON.stringify({
          baguaCounts: [...new Set(telR.map((t) => t.bgCount))],
          startMp: telR[0]?.mp,
          minMp,
          endMp,
          maxMp: telR[0]?.maxMp,
        }),
      )
    }

    console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 8))
    if (errors.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
