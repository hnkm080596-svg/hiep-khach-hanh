---
name: ws3d-dojo-live-capture
description: Deterministic Playwright WebGL + Pillow GIF capture workflow at the Immortal Wooden Dummy Dojo (Moc Nhan Bat Tu) on Cloud Linux (NVIDIA L4 GPU or CPU SwiftShader), including Drive binary asset preflight checks, manual-RAF frame stepping, < 825 KB 16 FPS GIF packing, and mandatory visual inspection before user review.
---

# WS 3D Live Moc Nhan Dojo Capture & Visual Proof Gate (`Hiep Khach Hanh`)

Use this skill whenever capturing live in-engine 3D gameplay proof GIFs and contact sheets for a Wuxia Combat Skill Kit inside `zone_starter_courtyard` (`Thanh Phong Thon` — **Moc Nhan Bat Tu** Dojo at `{ x: 1932, y: 1380 }`).

## Bundled Scripts

- [`scripts/capture_nhien_moc_dojo.mjs`](./scripts/capture_nhien_moc_dojo.mjs) — Cloud-portable ESM Playwright capture script (supports both CPU SwiftShader and GPU NVIDIA L4 ANGLE/GL, preflight Drive asset check, clean Dojo setup, deterministic manual-RAF stepping, and telemetry assertions).
- [`scripts/pack_nhien_moc_live_gifs.py`](./scripts/pack_nhien_moc_live_gifs.py) — Python 3 Pillow GIF assembler (`< 825 KB`, `16 FPS`, `disposal=1`, `Dither.NONE`, automatic `f_0000.jpg` ghost-frame drop, and `5x4` `nm_v8_dojo_proof.png` contact sheet).

---

## 1. Environment Variables & Preflight Drive Asset Gate

`capture_nhien_moc_dojo.mjs` and `pack_nhien_moc_live_gifs.py` read all paths from environment variables (zero hardcoded Windows paths or `msedge` channel dependencies):

| Variable | Default | Purpose |
|---|---|---|
| `CLOUD_REPO_ROOT` | `process.cwd()` | Git repository root (`/home/$USER/repos/hiep-khach-hanh` on GCE VM) |
| `CLOUD_SCRATCH_DIR` | `<REPO_ROOT>/.tmp_dojo` | Fast local NVMe/SSD scratch directory (`/home/$USER/work_scratch` on GCE VM) |
| `DOJO_RAW_DIR` | `<SCRATCH>/nhien_moc_dojo_v8` | Per-frame JPEG output folders (`slot1_*`, `slot2_*`, `slot3_*`, `slot4_*`) |
| `DOJO_OUT_DIR` | `<SCRATCH>/thieu_lam_nhien_moc_live_v8` | Final `< 825 KB` GIFs + `nm_v8_dojo_proof.png` + HUD/wave peak PNGs |
| `DOJO_URL` | `http://127.0.0.1:5173/` | Running Vite dev server URL |
| `DOJO_USE_GPU` | `0` (`false`) | `0` = CPU SwiftShader; `1` = hardware ANGLE/GL on GCE `g2-standard-4` NVIDIA L4 (`DISPLAY=:0`) |
| `DOJO_KIT_ID` | `shaolin_nhien_moc_tu_bi` | Equipped combat kit ID (`btn-starter-kit-<DOJO_KIT_ID>`) |

### Preflight Binary Asset Check (`landscape.glb`)
Heavy 3D binary assets (`public/assets/ws3d/**`) live on the 30 TB Google Drive mirror (`03_published_assets`) and are not stored in Git. Before launching Chromium, `capture_nhien_moc_dojo.mjs` verifies that `public/assets/ws3d/proto_wutong/landscape.glb` exists on disk. If missing on a fresh Cloud VM, run:
```bash
bash infra/cloud/sync/sync_assets_from_drive.sh pull-assets
```

---

## 2. Exact 3-Step Cloud Linux Capture Workflow

### Step 1 — Start Vite Dev Server (`127.0.0.1:5173`)
Launch Vite in daemon/background mode from the repo root (in Antigravity tool calls, use `run_command` with `IsDaemon: true`):
```bash
export CLOUD_REPO_ROOT="${CLOUD_REPO_ROOT:-$(pwd)}"
export CLOUD_SCRATCH_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}"
npm run dev -- --host 127.0.0.1 --port 5173
```
Verify readiness before capturing: `curl -sfI http://127.0.0.1:5173/ >/dev/null`.

### Step 2 — Run Playwright Dojo Capture + Pillow GIF Packer

#### Option A: CPU Mode Default (`e2-standard-4` Spot or Remote Agent Devbox — SwiftShader)
Works anywhere on headless Ubuntu 24.04 with zero GPU hardware (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`):
```bash
export DOJO_RAW_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/nhien_moc_dojo_v8"
export DOJO_OUT_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/thieu_lam_nhien_moc_live_v8"

node .agents/skills/ws3d-dojo-live-capture/scripts/capture_nhien_moc_dojo.mjs
python3 .agents/skills/ws3d-dojo-live-capture/scripts/pack_nhien_moc_live_gifs.py
```

#### Option B: GPU Mode (`g2-standard-4` NVIDIA L4 — Hardware Xorg EGL/GL, `5-10x` Faster)
When the VM is in GPU mode (`switch_vm_mode.sh gpu` with `/dev/nvidia0` + `DISPLAY=:0`):
```bash
export DISPLAY=:0
export DOJO_USE_GPU=1
export DOJO_RAW_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/nhien_moc_dojo_v8"
export DOJO_OUT_DIR="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/thieu_lam_nhien_moc_live_v8"

node .agents/skills/ws3d-dojo-live-capture/scripts/capture_nhien_moc_dojo.mjs
python3 .agents/skills/ws3d-dojo-live-capture/scripts/pack_nhien_moc_live_gifs.py
```

*Fast Partial Re-Capture Flags:* Pass `--only-123` (Slots `[1]`/`[2]`/`[3]`) or `--only-4` (Slot `[4]` Ultimate + Empowered `[1]`/`[2]`) to `capture_nhien_moc_dojo.mjs` when tuning a single slot without re-recording the full suite.

### Step 3 — MANDATORY `view_file` Visual Self-Inspection (STOP-SHIP Gate)
**NEVER** send GIFs or report completion to the user before opening the generated PNG proofs with `view_file` and verifying every item in Section 4 below:
- `$DOJO_OUT_DIR/nm_v8_dojo_proof.png` (`5x4` 20-panel contact sheet across all clips)
- `$DOJO_OUT_DIR/nm_v8_hud_swastika_lotus.png` (full HUD + passive badge + Swastika aura + Lotus stack petals)
- `$DOJO_OUT_DIR/nm_v8_khai_thien_5waves.png` (peak 5-wave cone fan + `Tu Bi` `1 HP` mercy check)

---

## 3. Deterministic Dojo Stage Architecture (How It Works & Adapting to New Kits)

### 3.1. Clean Arena at `Moc Nhan Bat Tu` (`{ x: 1932, y: 1380 }`)
- **Hero Placement:** Positioned directly west of the immortal wooden dummy (`templateId: 'moc_nhan_za001'` at `{ x: 1932, y: 1380 }`), facing `'east'` (`aimAngleRad = 0`, `x = 1795..1858, y = 1380`).
- **Patrol Mob Isolation:** Every non-dummy enemy (`!e.spawnSpec.isImmortalDummy`) is relocated to `{ x: 2600, y: 1100 }` (`homePosition = { 2600, 1100 }`, `basicCooldownRemainingSec = 99`, `actorState = 'idle'`, `isMoving = false`) so roaming bandits never photobomb the frame or pull auto-target away from the dummy.
  - *Exception:* When verifying `nonLethalFloorHp: 1` (`Tu Bi` mercy rule), a single mortal bandit is placed at `{ x: 1854, y: 1380 }` with `100/100 HP` and `basicCooldownRemainingSec = 99` to prove HP locks at `1` (`alive: true`).
- **Vitals & Lighting Reset:** Before each clip, `resetHeroAt` clears OOC debuffs via `rt.timedStatuses.clearOutOfCombatDebuffs(e, rt.hitPipeline.vitals)`, refills dummy HP via `rt.hitPipeline.vitals.restoreFullHp`, locks `setEnvironmentMode({ timeOfDay: 'noon', weather: 'clear' })`, and locks `setCameraOrbitOverride(0, camPitch, camDist)`.
- **Sim-Clock Invariant:** Because Playwright JPEG encoding takes real wall-clock milliseconds per frame, dummy out-of-combat timers (`dummyOutOfCombatSec` in `WorldCombatEnemyAi.ts`) MUST run on sim-clock `dtSeconds` — never `Date.now()`.

### 3.2. Manual-RAF Stepping & Dropping `f_0000.jpg`
1. `RAF_INIT` wraps `window.requestAnimationFrame` / `cancelAnimationFrame` and exposes `window.__SET_MANUAL_RAF__(enable)` + `window.__STEP_EXACT__(substeps, stepMs)`.
2. At the start of every `captureClip` call, the script runs:
   ```js
   window.__SET_MANUAL_RAF__(true)
   window.__STEP_EXACT__(12, 32)
   ```
   advancing `384ms` of virtual simulation time so camera orbit, actor idle pose, and modular weapon transforms settle completely before recording.
3. Each subsequent frame advances deterministically by `2 * 31ms = 62ms` (`~16.1 FPS` sim-time matching `16 FPS` GIF playback 1:1).
4. In `pack_nhien_moc_live_gifs.py`, **`files = files[1:]` drops `f_0000.jpg`** so any pre-RAF residual state from the prior clip never causes a 1-frame backwards jump at loop start.
5. GIFs are quantized against a 7-sample global `MEDIANCUT` palette with `Dither.NONE` and `disposal=1`, stepping down width/colors automatically until file size is **`< 825 KB`**. Always bump output filenames (`_v8` -> `_v9`, or `<sect>_<kit>_v1_*.gif`) when re-sharing in chat to bust image caches.

### 3.3. Adapting for Other Sect Kits (e.g., Vo Dang #1 `wudang_thai_cuc_vo_chieu`)
When creating a capture runner for a new sect kit, copy or parameterize `enrollAndPositionInDojo` and `CLIPS`:
- Enroll in the target sect zone (e.g., `sect_vo_dang`), select `btn-starter-kit-wudang_thai_cuc_vo_chieu`, buy/equip the chosen sword (`wp2*a`), and wait for `snap?.player?.equippedWeaponType === 'sword'`.
- Keep the exact same `zone_starter_courtyard` `{ x: 1932, y: 1380 }` Moc Nhan arena, patrol isolation at `{ 2600, 1100 }`, `RAF_INIT` + `__STEP_EXACT__(12, 32)` settle, and `files[1:]` `< 825 KB` GIF packing.

---

## 4. Mandatory `view_file` Visual Inspection Checklist

Inspect `nm_v8_dojo_proof.png` and peak screenshots with `view_file` and verify **all 9 checks** before reporting to the user:

1. **3D Cel-Anime World & Weapon Loaded:** Hero (`ba026`/`dd001`), modular weapon (`wp3001a` / `wp2*a` gripped cleanly in `ha_Hand_R`), and `Moc Nhan` dummy render on 3D courtyard flagstones (`is3dCelActive() === true`, zero 2D fallback sprites or missing terrain).
2. **Clamped Blade-to-Slash Alignment:** Crescent slash arcs hug the weapon blade trajectory (`localOffset` + `tiltDeg`) and stop cleanly at `endYawRad` — **zero** slash arcs spinning behind the Hero's back.
3. **Noon Sunlight Contrast (`NormalBlending`):** Primary blade waves, ground aura seals (`swastika_golden`), and stack petals (`lotus_five_petal`) remain saturated and crisp under bright noon lighting (not washed-out white `AdditiveBlending` haze).
4. **Spectral Overlay & Full-Blade Aura:** Transform spectral overlay (`1.65x` `MeshLambertMaterial` Fresnel) wraps both Hero body AND modular weapon (not invisible, not an opaque 3D statue), and blade flame/qi aura coats the entire blade length.
5. **Zero Square Texture Borders:** Ground decals, shockwaves, and floating runes have transparent edges (`borderMaxAlpha == 0`, zero visible square quad seams).
6. **Clean Framing & Smooth Stance Recovery:** Zero stray patrol bandits inside the frame; leaps/waves are not cropped at viewport edges; combo finishers return smoothly into combat idle.
7. **Readable Multi-Beat Dash & Return-to-Origin:** Agile dash (`E`) clearly separates vanish -> `/` -> `\` -> reappear cleave -> blink return to `castOrigin` (`[NHAT THIEM RETURN CHECK]` logs `endX` matching `startX`).
8. **HUD, Debuff Evolution & Vitals Telemetry:** HUD displays passive slot badge (`Bi Dong`) when active; dummy stacks progress `1..4` petals -> `5/5` golden bloom -> persistent `Kim Sat` seal (`-25%` Max HP); mortal test bandit stays alive at `hp: 1`; `[CONSOLE/PAGE ERRORS]` reports **`0`**.
9. **GIF Spec Compliance:** Every `.gif` is `< 825 KB`, `16 FPS`, `disposal=1`, has zero frame-0 jump (`f_0000.jpg` dropped), and uses a fresh cache-busting filename when re-rendered.

If **any** check fails, fix the underlying code, shader, offset, or camera crop and re-capture **before** presenting to the user.
