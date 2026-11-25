---
trigger: always_on
description: "Google AI Ultra 20x Zero-Local-Compute headless agent-only cloud infrastructure, canonical paths, and workflow conventions for Unity, Blender, Google Colab, and GCP Singapore."
---

# Cloud Workspace Memory (Zero Local Compute - Headless Agent-Only - Google AI Ultra 20x)

## 1. Hardware & Cloud Resources Policy
- **Local Windows PC (Thin Client Only):** Browser and Antigravity client only. User NEVER manually operates Blender or Unity UI; all Unity/Blender operations are executed autonomously by AI Agents.
- **GCP Headless Agent Workstation (`asia-southeast1` Singapore):**
  - Budget cap: `$100 USD/month` (Google AI Ultra 20x GCP developer credits).
  - Dual-Mode Single-Disk VM (`hkh-agent-vm` + persistent `hkh-agent-disk`, `auto-delete=no`) on **Ubuntu 24.04 LTS** (`$0` OS license, NO Desktop/XFCE/Moonlight/Sunshine, 0 public ports):
    - **CPU Mode (Default — `e2-standard-4` Spot, `~$0.05/hr`):** Swarm `/teamwork`, `UnityPy` extraction, TypeScript/Vue/Vitest, `pack_gulong_rigs.py` / GLB mesh building.
    - **GPU Mode (On-Demand — `g2-standard-4` Spot, 1x NVIDIA L4 24 GB VRAM, `~$0.52/hr`):** Swapped via `switch_vm_mode.sh gpu` when running `Unity -batchmode` (`Graphics.Blit`), Blender 5.2 EEVEE, or hardware Playwright WebGL lookbooks.
  - Control plane: **Antigravity Connect over SSH** and **Antigravity CLI Remote Control** (`agy remote-control start` -> controllable from phone/web at `antigravity.google.com`).
  - Minimal headless Xorg (`DISPLAY=:0`, guarded by `ConditionPathExists=/dev/nvidia0`) activates automatically only in GPU mode.
  - Network egress protection: Always use `--network-tier=STANDARD` (200 GiB/month free egress; zero video streaming egress).
  - Auto-shutdown: Idle watchdog (`15m` after agent/GPU finishes) + GCP Instance Schedule nightly cutoff (`02:00 ICT`).
- **Google Colab Headless Compute (`2,000 CCU/month`):**
  - Used for heavy unattended GPU batch jobs: Blender Cycles/OptiX renders, texture/lightmap baking, batch `.fbx`/`.glb` exports via `bpy`, and Unity ML-Agents GPU training (T4 / L4 / A100 / H100).
  - Mandatory safety rule: Every Colab notebook/script MUST wrap execution in `try ... finally` that copies outputs from local `/content/work` to Google Drive, flushes I/O (`os.sync()`), and executes `from google.colab import runtime; runtime.unassign()`.
- **Cloud Storage (`30 TB Google Drive`):**
  - Stores raw archives (`work/`, AssetBundles), `art-source/`, Google Flow Music raw exports (`01_art_source/audio/flow_raw/`), Colab job queues (`inbox/`, `outbox/`), published media mirrors, and backups.
  - NEVER place an active Unity `Library/`, `Temp/`, `Obj/`, or `node_modules/` directory directly on a Google Drive FUSE mount.
- **Google Flow / Flow Music (`25,000 Ultra Flow credits/month`, Lyria 3.5 + Veo):**
  - Exclusive source for original, copyright-clean Wuxia OST (`flowmusic.google` / `flow.google` web studio). **STRICT POLICY:** Audio generation uses **Google Flow credits ONLY**; NEVER consume `$100/mo` GCP/Gemini API credits for music generation.
  - Drop raw `.wav`/`.mp3`/`.mp4` Flow exports into `$CLOUD_AUDIO_FLOW_RAW/<bgm|ambient|combat|ui>/`, then run `infra/cloud/audio/process_flow_audio.py` (or Colab `04_flow_audio_mastering.ipynb`) for EBU R128 loudness normalization (`-16 LUFS` BGM, `-20 LUFS` ambient, `-12 LUFS` combat/ui), seamless loop crossfade, Ogg/WAV encoding, and `public/assets/audio/audio-manifest.json` parity.
- **AI Coding Agents:** Antigravity (App / CLI / SSH / Remote Control / Remote Agents), Jules, and Gemini CLI integrated via GitHub Private Repository.

## 2. Canonical Cloud Paths (Use Across C#, Python `bpy`, Shell & Colab Scripts)

All new scripts (Unity C#, Blender Python `bpy`, Colab notebooks, shell automation) MUST read paths from environment variables with these cloud-native defaults (no hardcoded Windows `E:\...` paths):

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

## 3. Blender & Unity Headless Conventions
- **Blender LTS Target:** Blender 5.2 LTS (`blender -b <file> -P <script> -- --cycles-device OPTIX` for Cycles/OptiX; `DISPLAY=:0` headless Xorg / EGL on GCE L4 for EEVEE & MCP).
- **Unity LTS Target:** Unity 6.3 LTS Linux Editor (`DISPLAY=:0 unity-editor -batchmode` WITHOUT `-nographics` when `Graphics.Blit` is required in `BakeWuxiaShowcase.cs`; with `-nographics` for pure ML-Agents Linux server builds).
- **I/O Staging Rule:** In Colab and GCE batch jobs, always stage inputs into `$CLOUD_SCRATCH_DIR`, execute heavy read/write locally, and sync final artifacts back to `$CLOUD_DRIVE_ROOT` before terminating.
