---
name: cloud-asset-and-flow-audio
description: Manage Zero-Local-Compute Cloud modes (Remote Agent $0 vs GCE CPU/GPU Spot VM vs Colab 2,000 CCU), sync 30 TB Google Drive binary assets, submit headless Blender Cycles/Unity FBX Colab jobs, and author/master original Wuxia OST & SFX using 100% Google Flow Music credits ONLY.
---
# Cloud Compute, 30 TB Drive Sync & Google Flow Audio (`cloud-asset-and-flow-audio`)

Use this skill whenever selecting or switching Cloud compute tiers, syncing heavy binary assets against the **30 TB Google Drive** mirror, submitting unattended **Blender 5.2 Cycles OptiX / Unity FBX** jobs to Google Colab (`2,000 CCU/month`), or adding/mastering Wuxia music and SFX via **Google Flow Music (`25,000 Flow credits/month` ONLY)**.

---

## 1. Cloud Compute Tiers & Cost Guardrails (`$100/mo` GCP Cap)

| Compute Mode | Spec & Hourly Cost | When to Use |
|---|---|---|
| **Antigravity Remote Agents** | Cloud container on GitHub Private (`$0` GCP) | Pure TypeScript/Vue/Vitest, docs, prompt authoring, and `process_flow_audio.py --merge-report` (no 51 GB archives / Unity / Blender needed). |
| **GCE VM — CPU Mode (Default)** | `hkh-agent-vm` `e2-standard-4` Spot (`~$0.05/hr`) | Swarm `/teamwork`, `UnityPy` read-only extraction, `extract_ws_zones.py`, GLB packing, `ffmpeg` audio mastering, `REQUIRE_BINARY_ASSETS=1 npm run verify`. |
| **GCE VM — GPU Mode (On-Demand)** | `hkh-agent-vm` `g2-standard-4` Spot, 1x NVIDIA L4 24 GB (`~$0.52/hr`) | `DISPLAY=:0 unity-editor -batchmode` (WITHOUT `-nographics` when `Graphics.Blit` is required), Blender 5.2 EEVEE (`DISPLAY=:0`), hardware WebGL lookbooks. |
| **Google Colab Headless** | T4 / L4 / A100 GPU or CPU (`2,000 CCU/mo`) | Heavy unattended Blender Cycles/OptiX renders, batch `.fbx`/`.glb` & PBR/lightmap baking, Unity ML-Agents training, or zero-VM Flow audio mastering (`~0 CCU` CPU). |

- **Single Persistent Disk Switching (`hkh-agent-disk`, `auto-delete=no`, `asia-southeast1`, `--network-tier=STANDARD`, `0` public ports):**
  ```bash
  ./infra/cloud/gcp/switch_vm_mode.sh gpu   # Enable L4 GPU + headless Xorg (:0)
  ./infra/cloud/gcp/switch_vm_mode.sh cpu   # Return to ~$0.05/hr CPU Spot immediately after GPU work
  ```
- Cost safety is enforced by `--network-tier=STANDARD` (`200 GiB/mo` free egress, zero video streaming), the `15m` `idle_watchdog.sh`, and the `02:00 ICT` nightly GCP Instance Schedule cutoff.

---

## 2. Canonical Cloud Environment Variables & FUSE Staging Law

All Python (`bpy`/CLI), C#, shell, and Colab scripts MUST resolve paths from environment variables with these defaults (zero hardcoded Windows `E:\...` paths):

| Logical Root | Env Variable | GCE Ubuntu VM Default | Google Colab Default |
|---|---|---|---|
| Git Repo Root | `CLOUD_REPO_ROOT` | `/home/$USER/repos/hiep-khach-hanh` | `/content/repos/hiep-khach-hanh` |
| Google Drive Cloud Root | `CLOUD_DRIVE_ROOT` | `/mnt/gdrive/HiepKhachHanh_Cloud` | `/content/drive/MyDrive/HiepKhachHanh_Cloud` |
| Fast Local Scratch (NVMe/SSD) | `CLOUD_SCRATCH_DIR` | `/home/$USER/work_scratch` | `/content/work` |
| Full Co Long Game & Bundles | `GULONG_ROOT_DIR` / `WUXIA_BUNDLES_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full` (`.../AssetBundles`) | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full` (`.../AssetBundles`) |
| Full Quy Coc Bat Hoang (QCBH) | `QCBH_ROOT_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/qcbh` | `$CLOUD_DRIVE_ROOT/00_raw_archives/qcbh` |
| Full Wandering Sword Game | `WANDERING_SWORD_ROOT_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` |
| Art Source (`.blend`/audio) | `CLOUD_ART_SOURCE` | `$CLOUD_DRIVE_ROOT/01_art_source` | `$CLOUD_DRIVE_ROOT/01_art_source` |
| Google Flow Raw Audio Drop | `CLOUD_AUDIO_FLOW_RAW` | `$CLOUD_DRIVE_ROOT/01_art_source/audio/flow_raw` | `$CLOUD_DRIVE_ROOT/01_art_source/audio/flow_raw` |
| Colab Job Inbox/Outbox | `CLOUD_COLAB_JOBS` | `$CLOUD_DRIVE_ROOT/02_colab_jobs` | `$CLOUD_DRIVE_ROOT/02_colab_jobs` |
| Published Asset Mirror | `CLOUD_ASSETS_MIRROR` | `$CLOUD_DRIVE_ROOT/03_published_assets` | `$CLOUD_DRIVE_ROOT/03_published_assets` |

- **Strict FUSE I/O Staging Rule:** NEVER place an active Unity `Library/`, `Temp/`, `Obj/`, `Logs/`, `.git/`, or `node_modules/` directory on a Google Drive FUSE mount. Always stage inputs into `$CLOUD_SCRATCH_DIR`, run heavy read/write locally on NVMe/SSD, and copy final artifacts back to `$CLOUD_DRIVE_ROOT`.

---

## 3. 30 TB Google Drive Binary Sync & `REQUIRE_BINARY_ASSETS=1`

GitHub tracks code and lightweight JSON manifests (`~18.7 MB`), while binary media (`GLB`, `PNG`, `WebP`, `OGG`, `WAV`) mirrors to `$CLOUD_ASSETS_MIRROR` (`03_published_assets/`). Use `infra/cloud/sync/sync_assets_from_drive.sh`:

```bash
# 1. Pull published binaries from Drive into public/assets/ (excludes *.json so Git manifests stay authoritative)
bash infra/cloud/sync/sync_assets_from_drive.sh pull-assets

# 2. Push newly generated/approved binaries from public/assets/ to Drive 03_published_assets/
bash infra/cloud/sync/sync_assets_from_drive.sh push-assets

# 3. Pull completed Colab job artifacts from 02_colab_jobs/outbox/ into $CLOUD_SCRATCH_DIR/colab_outbox
bash infra/cloud/sync/sync_assets_from_drive.sh pull-colab

# 4. Snapshot Unity Assets/ProjectSettings/Packages to 05_backups/ (excludes Library/Temp/Obj/Logs/Builds/.git)
bash infra/cloud/sync/sync_assets_from_drive.sh backup-unity /path/to/unity_project
```

- **Release Verification Gate (`REQUIRE_BINARY_ASSETS=1`):** When running full release/VM verification after `pull-assets`, set `REQUIRE_BINARY_ASSETS=1` (e.g. `REQUIRE_BINARY_ASSETS=1 npm run verify`) so asset architecture tests strictly assert every physical binary (`GLB`/`PNG`/`WebP`/`OGG`/`WAV`) and byte size on disk.

---

## 4. Queuing Headless Blender Cycles OptiX & Unity FBX Jobs to Colab

Use `infra/cloud/colab/submit_job.py` to package `.blend` jobs into `$CLOUD_COLAB_JOBS/inbox/<job_id>/job.json` for `01_blender_cycles_optix_render.ipynb` (`bpy_cycles_optix_worker.py`) and `02_blender_batch_fbx_bake.ipynb` (`bpy_batch_export_and_bake.py`):

```bash
# Single-session Cycles OptiX render + Unity-ready FBX export (-Z forward, Y up, FBX_SCALE_ALL, no leaf bones):
python3 infra/cloud/colab/submit_job.py blender \
  --blend "$CLOUD_ART_SOURCE/props/shrine_lantern.blend" \
  --task cycles_render_and_fbx \
  --engine CYCLES \
  --samples 128 \
  --frame-start 1 --frame-end 1 \
  --res-x 1920 --res-y 1080 \
  --export-format fbx \
  --per-collection

# Other supported --task modes: cycles_render | batch_fbx | batch_glb | bake_textures (--bake-size 2048)
# Inspect queued inbox & completed outbox status:
python3 infra/cloud/colab/submit_job.py status
```

- **Mandatory Colab CCU Safety Law:** Every Colab notebook/script (`01`..`04`) MUST wrap execution inside `try ... finally` that copies outputs from `/content/work` to `$CLOUD_DRIVE_ROOT`, flushes filesystem buffers via `os.sync()`, and executes:
  ```python
  from google.colab import runtime
  runtime.unassign()
  ```
  so GPU/CPU runtimes disconnect immediately and never leak `2,000 CCU/month`.

---

## 5. 100% Google Flow Credits ONLY Audio Workflow (ZERO GCP/Gemini Spend)

> **STRICT POLICY:** Original Wuxia music and ambient/SFX generation uses **Google Flow Music (`https://flowmusic.google` / `https://flow.google`, `25,000 Ultra Flow credits/month`, Lyria 3.5 + Veo) ONLY**. NEVER invoke paid GCP/Vertex/Gemini APIs or spend any `$100/mo` GCP developer credits for music generation.

### Step 1 — Author Curated Prompt & Present Export Spec to User

When the user asks to add or update music/ambience for any zone, sect, boss, or breakthrough scene:

1. Inspect existing prompt coverage and raw drop status:
   ```bash
   python3 infra/cloud/audio/process_flow_audio.py --list-prompts
   ```
2. Add or update the track spec in `infra/cloud/audio/wuxia_soundtrack_prompts.json` with:
   - Canonical `id` (e.g. `bgm_thanh_phong_thon`, `bgm_boss_tam_ma`), `category` (`bgm` | `ambient` | `combat` | `footstep` | `profession` | `ui`), `durationSecTarget`, `lufsTarget`, `loopSeamless`.
   - `flowPrompt` specifying: **BPM**, pentatonic/modal tonality, **traditional Wuxia instruments** (`guzheng, guqin, erhu, dizi bamboo flute, pipa, xiao, dagu war drums, bronze bells, gong`), and mandatory suffix **`strictly instrumental, no vocals, smooth loopable cadence`** (zero modern EDM synths).
3. Display to the user:
   - The **exact copy-paste `flowPrompt`** for `https://flowmusic.google` (30-second or full loop export as `.wav` or Flow+Veo `.mp4`).
   - The **exact target filename and Drive drop folder**: `$CLOUD_AUDIO_FLOW_RAW/<category>/<track_id>.wav` (e.g. `HiepKhachHanh_Cloud/01_art_source/audio/flow_raw/bgm/<track_id>.wav`).

### Step 2 — Master Loudness, Seamless Crossfade & Strict Manifest Merge

- **Option A — GCE VM or Environment WITH `ffmpeg`:**
  ```bash
  python3 infra/cloud/audio/process_flow_audio.py \
    --format both \
    --manifest-format ogg \
    --crossfade-sec 2.0 \
    --sync-drive-mirror
  # Equivalent wrapper: bash infra/cloud/sync/sync_assets_from_drive.sh master-flow-audio
  ```
- **Option B — Lightweight Remote Agent VM WITHOUT `ffmpeg` (or GCE VM Off):**
  1. Run Colab `infra/cloud/colab/04_flow_audio_mastering.ipynb` (`~0 CCU` CPU; masters `.ogg` + `.wav` + `flow-audio-report.json` to `$CLOUD_ASSETS_MIRROR/audio/` and auto-calls `runtime.unassign()`).
  2. Merge the report into `public/assets/audio/audio-manifest.json` locally **without `ffmpeg`**:
     ```bash
     python3 infra/cloud/audio/process_flow_audio.py \
       --merge-report "$CLOUD_ASSETS_MIRROR/audio/flow-audio-report.json" \
       --manifest-format ogg
     # Equivalent wrapper: bash infra/cloud/sync/sync_assets_from_drive.sh merge-flow-report
     ```

- **Mastering & `wuxiaAudioManifestM1Schema` (`1.0.0-wuxia-audio-m1`) Invariants:**
  - **EBU R128 Loudness Targets:** `-16 LUFS` (`bgm`), `-20 LUFS` (`ambient`), `-12 LUFS` (`combat`, `ui`), `-14 LUFS` (`footstep`, `profession`), `48 kHz` stereo, `2.0s` equal-power `acrossfade` seamless loop on `bgm` & `ambient`.
  - **Strict Entry Keys Only:** `audio-manifest.json` entries allow ONLY `id`, `category`, `file`, `format`, `bytes`, optional `role`, `source`, `channels`, `sampleRateHz`, `durationSec`. Mastering telemetry (`loopSeamless`, `lufsTarget`, `sourceDurationSec`) stays strictly inside `flow-audio-report.json`.
  - **Unique `entry.id` & 6 Canonical Categories:** Merging replaces existing entries by `id` across formats (`wav` -> `ogg`) with zero duplicate IDs and emits counts for all 6 categories (`ambient`, `bgm`, `combat`, `footstep`, `profession`, `ui`).

### Step 3 — Wire Zone Audio Profile & Verify

1. Wire `bgmId`, `ambientId`, `footstepId`, and `accentIds` inside `WORLD_ZONE_AUDIO_PROFILES` in `src/game/audio/WorldAmbientAudioController.ts` (note: if running strictly as `art-dev` in a swarm, hand off `src/game/audio/**` edits to `client-dev`).
2. Run the audio unit + contract verification suite:
   ```bash
   npx vitest run \
     src/game/audio/WorldAmbientAudioController.test.ts \
     src/game/audio/WuxiaAudioBridge.test.ts \
     tests/architecture/cloudFlowAudioContract.test.ts
   ```
