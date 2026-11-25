# Cloud Playbook — Quay Live Mộc Nhân Dojo & Đóng Gói GIF v8 (`Nhiên Mộc Từ Bi Đao`)

> Dùng ngay trên **GCE Ubuntu 24.04 VM (`hkh-agent-vm`)** (chạy tốt ở cả **CPU Mode SwiftShader** lẫn **GPU Mode NVIDIA L4 EGL**).
> Không phụ thuộc đường dẫn Windows hay Edge (`msedge`); đọc toàn bộ đường dẫn từ biến môi trường `CLOUD_REPO_ROOT` & `CLOUD_SCRATCH_DIR`.

---

## 1. Cách Chạy Nhanh Trên Cloud VM (3 Bước)

```bash
# Bước 1: Khởi động Vite dev server chạy nền tại port 5173
cd "${CLOUD_REPO_ROOT:-$HOME/repos/hiep-khach-hanh}"
nohup npm run dev -- --host 127.0.0.1 --port 5173 > /tmp/vite_5173.log 2>&1 &
sleep 3

# Bước 2: Lưu 2 script bên dưới vào ${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/dojo_capture/
# rồi chạy quay v8 + đóng gói 5 GIF (< 825 KB, 16 FPS, tự bỏ f_0000.jpg):
export DOJO_RAW_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/nhien_moc_dojo_v8"
export DOJO_OUT_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/thieu_lam_nhien_moc_live_v8"
node "${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/dojo_capture/capture_nhien_moc_dojo.mjs"
python3 "${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/dojo_capture/pack_nhien_moc_live_gifs.py"

# Bước 3: BẮT BUỘC mở các ảnh proof bằng read_file trước khi trình User!
#   - $DOJO_OUT_DIR/nm_v8_dojo_proof.png
#   - $DOJO_OUT_DIR/nm_v8_hud_swastika_lotus.png
#   - $DOJO_OUT_DIR/nm_v8_khai_thien_5waves.png
```

---

## 2. Script Quay Live Playwright (`capture_nhien_moc_dojo.mjs` — Chuẩn Cloud Linux/Cross-Platform)

```javascript
// Cloud-portable live Moc Nhan Dojo capture for Thieu Lam #3 Nhien Moc Tu Bi Dao v8.
// Uses Playwright bundled Chromium (SwiftShader in CPU mode, or ANGLE/EGL when DOJO_USE_GPU=1).

import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = process.env.CLOUD_REPO_ROOT || process.cwd()
const SCRATCH_DIR = process.env.CLOUD_SCRATCH_DIR || path.join(REPO_ROOT, '.tmp_dojo')
const OUT_DIR = process.env.DOJO_RAW_DIR || path.join(SCRATCH_DIR, 'nhien_moc_dojo_v8')
const LIVE_OUT_DIR = process.env.DOJO_OUT_DIR || path.join(SCRATCH_DIR, 'thieu_lam_nhien_moc_live_v8')
const URL = process.env.DOJO_URL || 'http://127.0.0.1:5173/'
const SAVE_KEY = 'hiep_khach_hanh.save.v1'
const USE_GPU = process.env.DOJO_USE_GPU === '1'

const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('@playwright/test')

const ONLY_4 = process.argv.includes('--only-4')
const ONLY_123 = process.argv.includes('--only-123')

if (!ONLY_4 && !ONLY_123) {
  fs.rmSync(OUT_DIR, { recursive: true, force: true })
} else if (ONLY_4) {
  fs.rmSync(path.join(OUT_DIR, 'slot4_phap_tuong_and_phach_tuyet'), { recursive: true, force: true })
} else if (ONLY_123) {
  for (const sub of ['slot1_tu_bi_1b', 'slot2_bat_phuong_wave', 'slot3_nhat_thiem_x']) {
    fs.rmSync(path.join(OUT_DIR, sub), { recursive: true, force: true })
  }
}
fs.mkdirSync(OUT_DIR, { recursive: true })
fs.mkdirSync(LIVE_OUT_DIR, { recursive: true })

const RAF_INIT = () => {
  const origRaf = window.requestAnimationFrame.bind(window)
  const origCancel = window.cancelAnimationFrame.bind(window)
  let manual = false, nextId = 1, lastTs = performance.now(), virtualTs = lastTs
  const queued = new Map(), activeRealIds = new Map()
  window.requestAnimationFrame = (cb) => {
    const id = nextId++
    if (!manual) {
      const realId = origRaf((ts) => { activeRealIds.delete(id); lastTs = ts; if (manual) { queued.set(id, cb); return } cb(ts) })
      activeRealIds.set(id, realId); return id
    }
    queued.set(id, cb); return id
  }
  window.cancelAnimationFrame = (id) => {
    queued.delete(id)
    const r = activeRealIds.get(id); if (r !== undefined) { origCancel(r); activeRealIds.delete(id) }
  }
  window.__SET_MANUAL_RAF__ = (enable) => {
    if (enable === manual) return
    manual = Boolean(enable)
    if (manual) { virtualTs = lastTs } else {
      const entries = [...queued.entries()]; queued.clear()
      for (const [id, cb] of entries) {
        const realId = origRaf((ts) => { activeRealIds.delete(id); lastTs = ts; if (manual) { queued.set(id, cb); return } cb(ts) })
        activeRealIds.set(id, realId)
      }
    }
  }
  window.__STEP_EXACT__ = (substeps = 2, stepMs = 25) => {
    for (let s = 0; s < substeps; s++) {
      virtualTs += stepMs
      const entries = [...queued.entries()]; queued.clear()
      for (const [, cb] of entries) { try { cb(virtualTs) } catch {} }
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
    if (k > 0) await page.evaluate(([sub, ms]) => window.__STEP_EXACT__(sub, ms), [stepSubsteps, stepMs])
    const info = await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const snap = s?.initData?.coordinator?.getSnapshot?.()
      return `${snap?.player?.pose ?? ''}:${snap?.player?.activeAnimClip ?? 'none'}:aura=${snap?.player?.weaponAuraKind ?? 'none'}`
    })
    seen.add(info)
    await page.screenshot({ path: path.join(dir, `f_${String(k).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 88, clip: clipBox })
  }
  await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
  console.log(`[CAPTURED ${name}] frames=${totalFrames} states=${JSON.stringify([...seen].slice(0, 14))}`)
}

async function main() {
  const gpuArgs = USE_GPU
    ? ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  const browser = await chromium.launch({ headless: true, args: gpuArgs })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(RAF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`) })

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.evaluate((k) => window.localStorage.removeItem(k), SAVE_KEY)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })
    await page.getByTestId('btn-save-now').click(); await page.waitForTimeout(150)

    await page.evaluate((key) => {
      const p = JSON.parse(window.localStorage.getItem(key)), now = Date.now()
      p.savedAtMs = now; p.slices.clock.lastSavedWallMs = now; p.slices.clock.lastSettledAtMs = now
      if (p.slices.equipment) p.slices.equipment.silver = 2500
      p.slices.world.currentZoneId = 'sect_tung_son_thieu_lam'; p.slices.world.position = { x: 2054, y: 1688 }
      p.slices.world.unlockedZoneIds = ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam', 'sect_tung_son_thieu_lam']
      window.localStorage.setItem(key, JSON.stringify(p))
    }, SAVE_KEY)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })

    // Enroll Thieu Lam + Nhien Moc Tu Bi Dao + equip Cuu Hoan Gioi Dao (wp3001a)
    await page.getByTestId('btn-drawer-sect').click()
    await page.waitForSelector('[data-testid="btn-trial-thieu_lam"]', { timeout: 15_000 })
    const tb = page.getByTestId('btn-trial-thieu_lam')
    await tb.click(); await tb.click(); await tb.click()
    await page.getByTestId('btn-branch-thieu_lam-xuat_gia').click()
    await page.getByTestId('btn-starter-kit-shaolin_nhien_moc_tu_bi').click()
    await page.getByTestId('btn-enroll-thieu_lam').click()
    await page.getByTestId('btn-close-m2-drawer').click()

    await page.getByTestId('btn-drawer-merchant').click()
    await page.waitForSelector('[data-testid="btn-buy-shop_postnatal_weapon_cuu_hoan_saber"]', { timeout: 15_000 })
    await page.getByTestId('btn-buy-shop_postnatal_weapon_cuu_hoan_saber').click()
    await page.getByTestId('btn-close-m2-drawer').click()
    await page.getByTestId('btn-drawer-equipment').click()
    await page.getByTestId('equipment-panel').getByRole('button', { name: 'Mặc' }).first().click()
    await page.getByTestId('btn-close-m2-drawer').click()
    await page.getByTestId('btn-save-now').click(); await page.waitForTimeout(150)

    await page.evaluate((key) => {
      const p = JSON.parse(window.localStorage.getItem(key)), now = Date.now()
      p.savedAtMs = now; p.slices.clock.lastSavedWallMs = now; p.slices.clock.lastSettledAtMs = now
      p.slices.world.currentZoneId = 'zone_starter_courtyard'; p.slices.world.position = { x: 1858, y: 1380 }
      p.slices.combat.autoCombatEnabled = false
      p.slices.combat.autoCastBySlot = { auto: true, special: false, agile: false, ultimate: false }
      p.slices.combat.equippedCombatKitId = 'shaolin_nhien_moc_tu_bi'
      p.slices.player.baseStats = { strength: 45, dexterity: 26, intelligence: 120, attunement: 85, vitality: 240 }
      window.localStorage.setItem(key, JSON.stringify(p))
    }, SAVE_KEY)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForSelector('.wuxia-status[data-ready="true"]', { timeout: 40_000 })

    const t0 = Date.now()
    while (Date.now() - t0 < 40_000) {
      const ok = await page.evaluate(() => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        const v = window.__HKH_DEBUG__?.getVfxStats?.()
        const snap = s?.initData?.coordinator?.getSnapshot?.()
        return Boolean(s?.activeRenderedZoneId === 'zone_starter_courtyard' && s?.playerRenderer?.is3dCelActive?.() && v?.meshPackLoaded && snap?.player?.equippedWeaponType === 'saber')
      })
      if (ok) break
      await page.waitForTimeout(150)
    }
    await page.waitForTimeout(650)

    const resetHeroAt = async (hx, hy, camPitch = 20.5, camDist = 23.0) => {
      await page.evaluate(([x, y, pitch, dist]) => {
        const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        const coord = s?.initData?.coordinator
        const rt = coord?.combatRuntime
        s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
        s?.setCameraOrbitOverride?.(0, pitch, dist)
        if (rt?.playerActor) {
          const p = rt.playerActor
          p.position.x = x; p.position.y = y; p.aimAngleRad = 0; p.facing = 'east'
          p.cooldownBySlot.set('auto', 0); p.cooldownBySlot.set('special', 0); p.cooldownBySlot.set('agile', 0); p.cooldownBySlot.set('ultimate', 0)
          p.combatEntity.currentMp = p.combatEntity.maxMp
          rt.reactionAdapter?.reset?.()
          for (const e of rt.enemies) {
            if (!e.spawnSpec.isImmortalDummy) {
              e.position.x = 2600; e.position.y = 1100; e.homePosition.x = 2600; e.homePosition.y = 1100
              e.basicCooldownRemainingSec = 99; e.actorState = 'idle'; e.isMoving = false
            } else {
              rt.timedStatuses?.clearOutOfCombatDebuffs?.(e, rt.hitPipeline.vitals)
              rt.hitPipeline?.vitals?.restoreFullHp?.(e.combatEntity, 'regen', e.id)
            }
          }
        }
        const snap = coord?.getSnapshot?.()
        const dummy = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
        if (dummy) coord.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: false })
      }, [hx, hy, camPitch, camDist])
      await page.waitForTimeout(250)
    }

    if (!ONLY_4) {
      await resetHeroAt(1858, 1380, 20.0, 21.5)
      await captureClip(page, 'slot1_tu_bi_1b', 46, 2, 31, { x: 260, y: 145, width: 760, height: 430 }, async (k) => {
        if (k === 2) await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }))
        if (k === 21) await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }))
      })
      await page.waitForTimeout(300)

      await resetHeroAt(1830, 1380, 21.0, 24.0)
      await captureClip(page, 'slot2_bat_phuong_wave', 34, 2, 31, { x: 200, y: 120, width: 880, height: 480 }, async (k) => {
        if (k === 2) await page.keyboard.press('Digit2')
      })
      await page.waitForTimeout(300)

      await resetHeroAt(1795, 1380, 21.0, 25.0)
      let midSkillX = null
      await captureClip(page, 'slot3_nhat_thiem_x', 56, 2, 31, { x: 200, y: 115, width: 880, height: 480 }, async (k) => {
        if (k === 2) await page.keyboard.press('Digit3')
        if (k === 22) midSkillX = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x)
        if (k === 52) {
          const endX = await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()?.player?.x)
          console.log('[NHAT THIEM RETURN CHECK]', JSON.stringify({ startX: 1795, midSkillX, endX }))
        }
      })
      await page.waitForTimeout(350)
    }

    if (ONLY_123) { console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 5)); return }

    await resetHeroAt(1858, 1380, 22.0, 25.0)
    await captureClip(page, 'slot4_phap_tuong_and_phach_tuyet', 54, 2, 31, { x: 180, y: 55, width: 920, height: 560 }, async (k) => {
      if (k === 2) await page.keyboard.press('Digit4')
      if (k === 22) await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: true }))
      if (k === 44) await page.evaluate(() => window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.dispatchCommand?.({ kind: 'toggle_auto_combat', enabled: false }))
      if (k === 50) {
        await page.screenshot({ path: path.join(LIVE_OUT_DIR, 'nm_v8_hud_swastika_lotus.png') })
        const debuffCheck = await page.evaluate(() => {
          const snap = window.__hkhPhaserGame?.scene?.getScene('WorldScene')?.initData?.coordinator?.getSnapshot?.()
          const d = snap?.enemies?.find((e) => e.templateId === 'moc_nhan_za001')
          return d ? { hp: d.hp, maxHp: d.maxHp, activeDebuffs: d.activeDebuffs } : null
        })
        console.log('[KIM SAT LOTUS STACKS ON DUMMY]', JSON.stringify(debuffCheck))
      }
    })
    if (ONLY_4) { console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 5)); return }
    await page.waitForTimeout(250)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const coord = s?.initData?.coordinator
      const rt = coord?.combatRuntime
      if (!rt?.playerActor) return
      const p = rt.playerActor
      p.position.x = 1796; p.position.y = 1380; p.aimAngleRad = 0; p.facing = 'east'
      p.cooldownBySlot.set('special', 0); p.combatEntity.currentMp = p.combatEntity.maxMp
      s?.setCameraOrbitOverride?.(0, 22.0, 26.5)
      for (const e of rt.enemies) {
        rt.timedStatuses?.clearOutOfCombatDebuffs?.(e, rt.hitPipeline.vitals)
        if (e.spawnSpec.isImmortalDummy) rt.hitPipeline?.vitals?.restoreFullHp?.(e.combatEntity, 'regen', e.id)
      }
      const mortal = rt.enemies.find((e) => !e.spawnSpec.isImmortalDummy && e.combatEntity.alive)
      if (mortal) {
        mortal.position.x = 1854; mortal.position.y = 1380; mortal.homePosition.x = 1854; mortal.homePosition.y = 1380
        mortal.combatEntity.unreducedMaxHp = 100; mortal.combatEntity.maxHp = 100; mortal.combatEntity.currentHp = 100
        mortal.basicCooldownRemainingSec = 99; mortal.actorState = 'idle'; mortal.isMoving = false
        coord.dispatchCommand({ kind: 'select_target', actorId: mortal.id, engage: false })
      }
    })
    await page.waitForTimeout(180)
    await captureClip(page, 'slot4_khai_thien_1hp', 50, 2, 31, { x: 180, y: 55, width: 920, height: 560 }, async (k) => {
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
            bandit: m ? { id: m.id, hp: m.combatEntity.currentHp, maxHp: m.combatEntity.maxHp, unreducedMaxHp: m.combatEntity.unreducedMaxHp, alive: m.combatEntity.alive, activeDebuffs: sm?.activeDebuffs } : null,
            dummy: dm ? { hp: dm.hp, maxHp: dm.maxHp, activeDebuffs: dm.activeDebuffs } : null,
          }
        })
        console.log('[TU BI + 5-WAVE KIM SAT CHECK]', JSON.stringify(mercy))
      }
    })

    console.log('[CONSOLE/PAGE ERRORS]', errors.length, errors.slice(0, 5))
  } finally {
    await browser.close()
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
```

---

## 3. Script Đóng Gói 5 GIF + Proof Sheet 5×4 (`pack_nhien_moc_live_gifs.py`)

```python
import glob, os
from PIL import Image, ImageDraw

SCRATCH = os.environ.get('CLOUD_SCRATCH_DIR', '/tmp')
SRC_ROOT = os.environ.get('DOJO_RAW_DIR', os.path.join(SCRATCH, 'nhien_moc_dojo_v8'))
OUT_DIR = os.environ.get('DOJO_OUT_DIR', os.path.join(SCRATCH, 'thieu_lam_nhien_moc_live_v8'))
os.makedirs(OUT_DIR, exist_ok=True)

CLIPS = [
    ('slot1_tu_bi_1b', 'nm_v8_slot1_tu_bi_1b.gif', 390, 16, [5, 13, 21, 36]),
    ('slot2_bat_phuong_wave', 'nm_v8_slot2_bat_phuong_wave.gif', 410, 16, [5, 7, 10, 14]),
    ('slot3_nhat_thiem_x', 'nm_v8_slot3_nhat_thiem_x.gif', 380, 16, [8, 13, 22, 36]),
    ('slot4_phap_tuong_and_phach_tuyet', 'nm_v8_slot4_phap_tuong_phach_tuyet.gif', 350, 16, [18, 28, 38, 49]),
    ('slot4_khai_thien_1hp', 'nm_v8_slot4_khai_thien_1hp.gif', 355, 16, [28, 31, 36, 45]),
]

def build_global_palette(imgs, colors):
    step = max(1, len(imgs) // 7)
    samples = imgs[::step][:7]
    w, h = samples[0].size
    sw, sh = min(160, w), min(100, h)
    atlas = Image.new('RGB', (sw * len(samples), sh))
    for i, im in enumerate(samples):
        atlas.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (i * sw, 0))
    return atlas.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

def save_gif(folder, out_name, target_w, fps):
    files = sorted(glob.glob(os.path.join(SRC_ROOT, folder, 'f_*.jpg')))
    if len(files) > 2:
        files = files[1:]  # Drop pre-RAF stale f_0000 frame
    out_path = os.path.join(OUT_DIR, out_name)
    trials = [(1, 1.00, 72), (1, 0.90, 64), (1, 0.82, 56), (1, 0.76, 48), (2, 1.00, 72), (2, 0.90, 64)]
    for step, w_scale, colors in trials:
        chosen = files[::step]
        tw = int(round(target_w * w_scale))
        imgs = []
        for f in chosen:
            im = Image.open(f).convert('RGB')
            w, h = im.size
            nh = int(round(h * tw / w))
            imgs.append(im.resize((tw, nh), Image.Resampling.LANCZOS))
        pal_ref = build_global_palette(imgs, colors)
        pal_frames = [im.quantize(palette=pal_ref, dither=Image.Dither.NONE) for im in imgs]
        dur = int(round(1000 / max(8, fps / step)))
        pal_frames[0].save(out_path, save_all=True, append_images=pal_frames[1:], duration=dur, loop=0, optimize=True, disposal=1)
        kb = os.path.getsize(out_path) / 1024
        if kb < 825 or (step == 2 and colors == 64):
            print(f'{out_name}: {kb:.1f} KB ({len(pal_frames)}f, {tw}x{nh}, {colors}c, step={step})')
            return files, kb
    return files, 0

rows = []
for folder, out_name, tw, fps, sample_idxs in CLIPS:
    files, _ = save_gif(folder, out_name, tw, fps)
    row_imgs = []
    for idx in sample_idxs:
        f = files[min(idx, len(files) - 1)]
        im = Image.open(f).convert('RGB').resize((360, 215), Image.Resampling.LANCZOS)
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, 360, 22], fill=(16, 18, 24))
        d.text((6, 4), f'{folder} | f{idx:02d}', fill=(255, 220, 120))
        row_imgs.append(im)
    rows.append(row_imgs)

sheet = Image.new('RGB', (360 * 4, 215 * len(rows)), (12, 14, 18))
for r, rimgs in enumerate(rows):
    for c, im in enumerate(rimgs):
        sheet.paste(im, (c * 360, r * 215))
proof_path = os.path.join(OUT_DIR, 'nm_v8_dojo_proof.png')
sheet.save(proof_path)
print('Saved proof sheet:', proof_path)
```
