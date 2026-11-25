---
name: colong-skill-kit-pipeline
description: End-to-end pipeline for auditing, designing, packing, and implementing Wuxia Martial Sect Heart Methods and 4-slot Combat Skill Kits ([1] Auto, [2] Special W, [3] Agile E, [4] Ultimate R + [Q] Weapon Parry/Execute) using 1:1 Co Long previews, 5-worker parallel swarm execution, and Rule A13 / Three.js contracts.
---

# Co Long 1:1 Skill Kit Pipeline (`Hiep Khach Hanh`)

Use this skill whenever auditing, designing, packing, or implementing any Wuxia Martial Sect Heart Method or 4-slot Combat Skill Kit (`[1]` Auto, `[2]` Special `W`, `[3]` Agile / Qinggong `E`, `[4]` Ultimate `R`, plus `[Q]` Weapon Parry / Perfect Parry Execute `Xu Quyet!`).

## 0. Canonical Cloud Paths & Read-Only Boundaries

Always resolve external asset archives and scratch folders from environment variables (never hardcode Windows `E:\...` or `C:\Users\...` paths, and never place Unity `Library/`, `Temp/`, `Obj/`, or `node_modules/` on a Google Drive FUSE mount):

| Logical Path | Environment Variable | GCE Ubuntu VM Default | Google Colab Default |
|---|---|---|---|
| Repo Root | `CLOUD_REPO_ROOT` | `/home/$USER/repos/hiep-khach-hanh` | `/content/repos/hiep-khach-hanh` |
| Google Drive Root (30 TB) | `CLOUD_DRIVE_ROOT` | `/mnt/gdrive/HiepKhachHanh_Cloud` | `/content/drive/MyDrive/HiepKhachHanh_Cloud` |
| Fast Local NVMe/SSD Scratch | `CLOUD_SCRATCH_DIR` | `/home/$USER/work_scratch` | `/content/work` |
| GuLong AssetBundles (Read-Only) | `GULONG_ROOT_DIR` / `WUXIA_BUNDLES_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full/AssetBundles` | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full/AssetBundles` |
| Wandering Sword Archive (Read-Only) | `WANDERING_SWORD_ROOT_DIR` / `WS_PAK_PATH` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` |
| Unity 6.3 LTS Linux Editor | `WUXIA_UNITY_EXE` | `unity-editor` (`DISPLAY=:0`, GPU L4 mode) | N/A |
| Blender 5.2 LTS | `WUXIA_BLENDER_EXE` / `BLENDER_EXE` | `blender` | `blender` |

**Strict Read-Only Rule:** Never modify files inside `GuLong AssetBundles`, `Wandering Sword`, `QCBH`, or `E:\tutienidle`.

---

## Phase 1 — 1:1 Co Long Wide-Angle Consultation Gate (BEFORE Writing Any Gameplay or 3D Code)

Never write core TypeScript or Three.js VFX code for a new Heart Method before the user reviews 1:1 authentic Co Long previews and selects option codes.

### 1.1. Authentic Unity 6.3 Timeline Preview Rendering
- Use [`scripts/proto/render_colong_skill_previews.py`](../../../scripts/proto/render_colong_skill_previews.py) (`BakeCoLongSkillPreview.RunFromCli`), which plays exact `TimelineAsset` `AnimationClip` tracks + authentic `AssetBundles/effects` prefabs on `ba026` with a dark training dummy at `(0, 0, 2.2)` and BiRP shader remapping (`0` edits to `src/**` or `public/**`).
- **ZERO Improvised Prefab Kitbashes:** Never assemble fake Unity preview scenes out of broken/mismatched prefabs (such as square-bordered `swastika_y` quads or floating `hand_light_ball_y_02_loop` spheres). Render 100% authentic Co Long timelines.
- **GPU Batchmode Execution (GCE `g2-standard-4` NVIDIA L4):**
  - Switch VM to GPU mode (`switch_vm_mode.sh gpu`) so headless Xorg (`DISPLAY=:0`) is active on `/dev/nvidia0`.
  - Invoke Unity 6.3 with `DISPLAY=:0 unity-editor -batchmode` **WITHOUT `-nographics`** (`Graphics.Blit` in the preview baker requires an active GPU context; `-nographics` is strictly reserved for headless ML-Agents server builds).
  - **Lock Serialization:** Serialize access to `tools/wuxia-sprite-pipeline/work/unity-scratch` so only one Unity batchmode process touches the project folder at a time.

### 1.2. Wide-Angle Camera & GIF Encoding Contract
- **Wide Full-Stage Framing (Zero Border Clipping):**
  - Standard wide angle: `camPos [7.8, 5.2, -3.6]`, `fov = 46`.
  - High-leap / long-dash wide angle (for Qinggong jumps up to `~5m` like `gl_skill_single_028` or `5.1m` dashes like `gl_skill_single_092`): `camPos [8.6, 5.6, -4.0]`, `fov = 48`.
- **Render & GIF Spec:**
  - Aspect / panel framing: `540:380` (`540x380` raw render panels).
  - Animated GIFs: **`< 850 KB`** per file, **`16 FPS`**, **`disposal=1`**, global `MEDIANCUT` palette with `Dither.NONE`.
  - **Cache Busting:** Always emit **fresh filenames** on every preview revision so chat and browser caches never serve stale animations.
  - Run `--stage gate` first and visually inspect the gate sheet via `view_file` (`0` magenta shader errors, `0` clipped arcs) before running `--stage assemble`.

### 1.3. Structured Option Codes & Gold Consultation Template
Follow [`docs/handoff/consult_04_vo_dang_thai_cuc_vo_chieu.md`](../../../docs/handoff/consult_04_vo_dang_thai_cuc_vo_chieu.md) and [`docs/handoff/vo_dang_thai_cuc_manifest.json`](../../../docs/handoff/vo_dang_thai_cuc_manifest.json) as the canonical consultation format:
1. **Weapon Candidates (`wp*`):** Curated sect-appropriate weapons (e.g., `wp2001a..wp2029a` straight swords for Vo Dang, `wp3001a` Nine-Ring Buddhist Saber for Thieu Lam #3) with length (`m`), triangle count, and decimation note if raw tris exceed the `<= 500 KB` GLB budget (e.g., `wp2016a` `20,400` tris with tassel).
2. **Combat Stance (`0A` / `0B`) & `[Q]` Parry Block:** Two idle stances (`fight_single_idle*`, `fight_both_idle*`, etc.) plus the standard weapon-class `[Q]` block clip (`fight_single_block01`).
3. **Slot `[1]` Auto (`1A` / `1B`):**
   - `1A`: Single continuous multi-beat `TimelineAsset` (e.g., `gl_skill_single_002`).
   - `1B`: 3 discrete chained clips (e.g., `099 -> 014 -> 098` or `100 -> 101 -> 015`) for crisp ARPG cancel/dodge responsiveness.
4. **Slot `[2]` Special `W` (`2A`–`2D`):** 4 authentic timeline candidates matching the sect mechanic (flag any clip already claimed by another sect kit, e.g., `gl_skill_single_054` roar claimed for Shaolin #3 `[4]`).
5. **Slot `[3]` Agile / Qinggong `E` (`3A`–`3D`):** 4 mobility/aerial candidates annotated with peak height (`m`) and forward travel (`m`).
6. **Slot `[4]` Ultimate `R` (`4A`–`4D`):** 4 ultimate/formation/transform candidates.
7. **Bonus `[Q]` Perfect Parry Execute (`PE-A` / `PE-B`):** Single-target weapon-class finisher options for [`docs/design/wuxia-reboot/weapon-parry-animations.md`](../../../docs/design/wuxia-reboot/weapon-parry-animations.md).
8. **Companion Manifest JSON:** Save `<kit>_manifest.json` mapping option codes to `TimelineAsset` IDs and peak frame numbers.

**Consultation Gate Rule:** Present the table + wide-angle GIFs and **WAIT for the user's selection**. Keep **1:1 original Co Long visuals** by default; only design custom multi-beat/transform choreography when the user explicitly requests bespoke mechanics.

---

## User's Locked Combat Feel & Aesthetic Preferences

Distilled across Shaolin #1 (`La Han Ban Nhuoc Cong`), Shaolin #2 (`Vi Da Phuc Ma Con`), and Shaolin #3 (`Nhien Moc Tu Bi Dao` v8 — see [`docs/handoff/CONVERSATION_STATE_AND_DECISIONS.md`](../../../docs/handoff/CONVERSATION_STATE_AND_DECISIONS.md)):

1. **Asymmetric Martial Rhythm (`"1-2 ... BUM 3!"`):**
   - Never ship robotic, evenly spaced auto-attack cadences.
   - Pair quick opening strikes with a decisive heavy finisher (e.g., normal `[1]` `0.46s -> 0.36s -> 0.85s` with `0.55s` cycle CD; empowered `[1]` rapid flurry `0.28s / 0.26s / 0.36s` with `0.30s` cycle CD and `0.10s` `repeatHitSpec`).
2. **Seamless Return to Combat Stance:**
   - Combo finishers and buff roars must blend their final recovery frames cleanly back into the selected combat idle (`0A`/`0B`) with **`maxRotDiff <= 0.05 deg`** and grounded feet (`y = 0`).
   - Always use pose name **`rest`** for sitting/recuperating — NEVER `meditate`.
3. **Single Crisp Melee Slash + Synchronized Blade Wave (`W`):**
   - Avoid clumsy backward hops, avoid swinging twice to fire only one projectile, and avoid generic vertical spheres/rings when firing a blade wave.
   - Preferred melee+wave structure: **1 crisp melee draw-slash** (`75%` damage) that detaches **1 horizontal 3D crescent wave** (`25%` damage via `secondaryProjectileSpec` right at peak cut `~0.22s`) aligned to the exact blade plane and scale.
   - For multi-wave cone slams (e.g., `Khai Thien` `52 deg` 5-wave fan): set `suppressPrimaryMaxHpShred: true` on the slam and let each projectile wave apply `+1` stack independently (**"hit more waves = add more stacks"**, `1..5` stacks at close range).
4. **Strict Non-Overlapping Multi-Beat Dashes (`E`):**
   - Separate every beat in time so high-speed dashes remain readable:
     `Instant Vanish / Afterimage -> Afterimage Slash 1 (/) -> Afterimage Slash 2 (\) -> Afterimages Dissolve & Hero Reappears Executing Cleave + Burst -> Return to castOrigin` (`returnToOriginAfterSec`, e.g., `0.72s`, with origin/destination flash, auto-cancelled if `[Q]` Parry interrupts).
5. **Translucent Spectral Body Overlay + Full-Blade Aura (`R`):**
   - Never use opaque 3D statue/avatar meshes (`buddha_phap_tuong_avatar.glb`) or floating balls stuck to hands (`hand_light_ball_y_02_loop`).
   - Use a **`1.65x` translucent Fresnel spectral overlay** (`ws3dSpectralPhapTuong.ts`) synced directly to the Hero skeleton + weapon bones, paired with a **full-length blade flame/qi aura** (`ws3dWeaponAura.ts`, e.g., `0.944m` along the blade) and clean rotating ground seals / stack petals (`1..4` petals -> `0.75s` 5-petal bloom/spin/ascend/dissolve on `5/5` completion -> compact persistent OOC debuff seal).

---

## Phase 2 — 5-Worker Parallel Swarm Execution (Once User Picks Option Codes)

Immediately fan out independent work across parallel subagents (`Workspace: inherit`, strictly disjoint file ownership, **NO** `git checkout/rebase/reset/commit/push` inside workers). **Serialize ONLY `tools/wuxia-sprite-pipeline/work/unity-scratch`.**

### Worker 1: `rig-packer` (Weapon GLB, Shared Bone-Only Anim Pack & 240-FPS Blade Measurement)
Reference: [`scripts/proto/pack_nhien_moc_saber_assets.py`](../../../scripts/proto/pack_nhien_moc_saber_assets.py) & [`docs/handoff/NHIEN_MOC_V8_TECHNICAL_SPEC.md`](../../../docs/handoff/NHIEN_MOC_V8_TECHNICAL_SPEC.md).
- **Modular Weapon GLB (`public/assets/ws3d/weapons/<wpId>_<type>.glb <= 500 KB`):**
  - Pre-align grip pivot and orientation to `ha_Hand_R` (and `ha_Hand_L` when dual-wielding/off-hand) identity `(0, 0, 0)` matching Unity 6.3 1:1, embedding diffuse, normal, and ORM metallic-roughness maps.
- **Shared Bone-Only Animation Pack (`public/assets/ws3d/actors/anims/hero_anim_<kit>.glb <= 1.2 MB`):**
  - `24 FPS` combat clips / `12 FPS` looping `combat_idle_<weapon>`.
  - **Rotation-only child bone tracks + `Bip001 Pelvis` relative translation** so a single pack drives both male `vo_mon_nam_ba026.glb` (`<= 3.0 MB`) and female `vo_mon_nu_dd001.glb` (`<= 3.0 MB`) with **0 XZ drift**.
  - Lock grounded foot height (`y = 0`, `GROUND_TARGET_FOOT_Z = 0.155`, `GROUND_MAX_PELVIS_UP_M = 0.015`).
  - Blend recovery frames smoothly into `combat_idle_<weapon>` with **`maxRotDiff <= 0.05 deg`**; zero `meditate` clip names.
- **240-FPS `ha_Hand_R` Blade-Tip Trajectory Table:**
  - Sample every combat clip at `240 FPS` with the packed weapon attached to `ha_Hand_R` and publish exact `[start..peak..end]` cut frames, sweep direction (`R -> L` vs `L -> R`), Hero-local `localOffset [rightM, yM, fwdM]`, `tipR`, `'YXZ'` `tiltDeg`, clamped `startYawRad -> endYawRad`, and `contactFrame` for `ws-engine` and `core-skill-impl`.
  - Render rig proof contact sheet verifying grip across all clips + `dd001` female rig compatibility, and inspect via `view_file`.

### Worker 2: `vfx-auditor` (Delta Native 3D VFX Extraction & Alpha Border Gate)
Reference: [`scripts/proto/extract_native_vfx_pack.py`](../../../scripts/proto/extract_native_vfx_pack.py) & [`tests/architecture/ws3dAssets.test.ts`](../../../tests/architecture/ws3dAssets.test.ts).
- Extract normalized Y-up 3D FX meshes (`<= 800` tris, `<= 256 KB` each) and `256–512px` PNG textures from `$WUXIA_BUNDLES_DIR/effects` and `$WS_PAK_PATH` into `public/assets/ws3d/vfx/`, updating `manifest.json` and `vfx_slot_registry.json`.
- **Hard Pack Budget:** Total `public/assets/ws3d/vfx/` size (`diskBytes` and `manifest.totalBytes`) MUST stay **`< 7.8 MB`**. Reuse existing textures/meshes across sects before adding new files.
- **Zero Square Border Gate:** Verify **`borderMaxAlpha == 0`** across all 4 outer 1px borders (`top`, `bottom`, `left`, `right`) of every texture via Pillow/NumPy so billboards and ground decals never exhibit rectangular edges in 3D space.

### Worker 3: `core-skill-impl` (Declarative Core Contracts, Sect Module & Vitals/Clock Laws)
Scope: `src/core/sect/modules/<sect>/`, `src/core/contracts/`, `src/core/world-combat/`, `src/data/`, `src/locales/`.
- **Rule A13 — Zero Content-ID Branching:**
  - `0` `if (sectId === ...)` or `if (skillId === ...)` or `switch` branches in `src/core/**` (outside `src/core/sect/modules/<sect>/`) or `src/game/ws3d/**` (enforced by `martialSectIsolation.test.ts` and `npm run qa:check`).
  - Express any new skill behavior through declarative Zod schemas in [`src/core/contracts/combat.ts`](../../../src/core/contracts/combat.ts), [`src/core/contracts/combatVfx3d.ts`](../../../src/core/contracts/combatVfx3d.ts), and [`src/core/contracts/worldRuntime.ts`](../../../src/core/contracts/worldRuntime.ts).
- **Law #1 — `EntityVitalsSystem.ts` Sole Vitals Writer:**
  - [`src/core/combat/EntityVitalsSystem.ts`](../../../src/core/combat/EntityVitalsSystem.ts) is the **SOLE** authority allowed to mutate `maxHp`, `currentHp`, `unreducedMaxHp`, `effectiveMaxHpReductionFraction`, and `alive` (enforced by `vitalsWriteAuthority.test.ts`). Route all Max HP shred (`setEffectiveMaxHpReduction`), non-lethal `1 HP` floors, heals, and stat ceiling updates (`syncStatCeilings`) through `EntityVitalsSystem`.
- **Law #2 & Law #3 — Headless Core & Sim-Clock `dtSeconds`:**
  - `0` Vue, Pinia, Phaser, or Three.js imports in `src/core/**`; `0` explicit `any`; `0` empty `catch {}`.
  - Advance every cooldown, buff, channel, and out-of-combat reset (`dummyOutOfCombatSec` in `WorldCombatEnemyAi.ts`) strictly via **`dtSeconds`** sim-clock — **NEVER `Date.now()`** wall-clock.
- **Universal `[Q]` Parry Force-Cancel ([`weapon-parry-animations.md`](../../../docs/design/wuxia-reboot/weapon-parry-animations.md)):**
  - Pressing `[Q]` (`tryActivateParry` in `WorldCombatRuntime.ts`) immediately cancels active channels, clears `pendingMultiHitStages`, cancels pending `returnToOriginAfterSec` teleports, resets `attackPoseRemainingSec = 0` / `activeAnimClip = null`, and snaps into the weapon-class Parry stance (chaining into `Xu Quyet!` Execute on `0.15s` Perfect Parry Break of non-bosses; bosses enter `3.5s` `+35%` Vulnerable Break Stun).
- **Law #8 — Code, Complexity & i18n Parity:**
  - Plain ASCII English comments in all `.ts/.vue/.js/.mjs/.cjs` files (`asciiComments.test.ts`).
  - 100% Vietnamese UI text with full key parity across `src/locales/vi.json` and `src/locales/en.json` (`i18nKeyParity.test.ts`).
  - Production files `< 400` warn / `< 700` fail LOC, per-function cognitive complexity `<= 25`, and any new folder mapped in `qa/lens-map.json`.

### Worker 4: `ws-engine` (Three.js 3D Skill Renderer, Blending & Skinned Shaders)
Scope: `src/game/ws3d/**` (entry bundle `index-*.js < 900 KB`).
- **Hero-Local Three.js Coordinate System & Clamped Slash Yaw:**
  - `+Z` = forward toward target; `+Y` = up; **`+X` = Hero's LEFT** (`-X` = Hero's RIGHT).
  - `localOffset = [rightM, yM, fwdM]` with **`rightM = -threeX`**, rotated by `heroAimYawRad`.
  - Yaw `atan2(x, z)`: `0 deg` = `+Z` forward, `-90 deg` = Hero right, `+90 deg` = Hero left (`R -> L` yaw increases; `L -> R` yaw decreases).
  - **Clamped `startYawRad -> endYawRad` ONLY:** Bind slash arcs using the 240-FPS measured `startYawRad -> endYawRad` and `localOffset`. **NEVER** use unbounded `rotSpeedRad` on melee slashes (e.g., `11.5 rad/s * 0.42s = 277 deg` spins the slash arc behind the Hero's back!).
- **Noon Sunlight Readability (`THREE.NormalBlending`):**
  - `AdditiveBlending` washes out into pale white haze on bright daytime grass or glowing ground fissures.
  - Primary blade crescents (`ws3dGoldenCrescentMesh.ts`), ground seals, and stack petals (`ws3dDebuffVisuals.ts`) MUST use **`THREE.NormalBlending`**, `toneMapped: false`, `depthWrite: false`, and a **`renderOrder` above ground decals** (e.g., `renderOrder: 24`).
- **`SkinnedMesh` Spectral Overlay Rule (`THREE.MeshLambertMaterial`):**
  - **NEVER** use `THREE.MeshBasicMaterial` with normal-dependent vertex shaders on a `SkinnedMesh` (`MeshBasicMaterial` omits `objectNormal` -> invisible/broken shader!).
  - Always build spectral overlays on **`THREE.MeshLambertMaterial`** reading `transformedNormal` immediately after `#include <defaultnormal_vertex>` (see `ws3dSpectralPhapTuong.ts`), and hook `attachModularWeapon` (`attachSpectralWeapon`) so asynchronously loaded modular weapon GLBs also receive the spectral shell.

### Worker 5: `anim-cataloger` (Optional Parallel Lookahead Worker)
- As soon as `rig-packer` releases `tools/wuxia-sprite-pipeline/work/unity-scratch`, run the Phase 1 1:1 Co Long wide-angle audit for the **next Heart Method in queue** (e.g., auditing Vo Dang #2 `wudang_luong_nghi_hoa_kinh` while Workers 1–4 implement Vo Dang #1) so user consultation never blocks the pipeline.

---

## Phase 3 — Fast Iteration Loop, Live Dojo Proof & Final `"chốt"` Gate

### 3.1. Fast Iteration Loop (During Implementation & Visual Tuning Rounds)
Run **ONLY** targeted tests and static checks (`~5–15s`) while iterating:
```bash
# 1. Targeted unit + architecture invariants
npx vitest run \
  src/core/world-combat/<SectSkillTest>.test.ts \
  src/game/ws3d/ws3dVfx.test.ts \
  tests/architecture/ws3dAssets.test.ts \
  tests/architecture/martialSectIsolation.test.ts \
  tests/architecture/vitalsWriteAuthority.test.ts \
  tests/architecture/asciiComments.test.ts \
  tests/architecture/i18nKeyParity.test.ts

# 2. Full project + test tsconfig type-check (vue-tsc --build checks test tsconfigs too!)
npm run type-check

# 3. Zero-warning ESLint + QA rules/complexity/lens gate
npm run lint && npm run qa:check
```

### 3.2. Live Moc Nhan Dojo Capture & Mandatory Eye Inspection
Invoke the **`ws3d-dojo-live-capture`** skill to record live `16 FPS` `< 825 KB` GIFs at `{ x: 1932, y: 1380 }` (`Moc Nhan Bat Tu`) and **visually inspect** every proof contact sheet and peak PNG via `view_file` before presenting to the user. Fix any visual defect immediately before reporting.

### 3.3. Final `"chốt"` Gate (Run STRICTLY ONCE After User Approves)
Do **NOT** run full `npm run verify` + `npm run test:e2e` between minor visual/tuning rounds. Run the full release-grade suite **STRICTLY ONCE AFTER** the user explicitly replies `"chốt"` for that Heart Method:
```bash
npm run verify && npm run test:e2e
```
