---
trigger: always_on
description: "Google AI Ultra 20x Zero-Local-Compute cloud infrastructure, canonical paths, and workflow conventions for Unity, Blender, Google Colab, and GCP Singapore."
---

# Cloud Workspace Memory (Zero Local Compute - Google AI Ultra 20x)

## 1. Hardware & Cloud Resources Policy
- **Local Windows PC (Thin Client Only):** Display, browser, Moonlight/Parsec, SSH, and Antigravity client only. NEVER assume Unity Editor, Blender rendering, or heavy builds execute on local CPU/GPU when authoring cloud-targeted scripts.
- **GCP Interactive Workstation (`asia-southeast1` Singapore):**
  - Budget cap: `$100 USD/month` (Google AI Ultra 20x GCP developer credits).
  - Default VM target: Spot VM `g2-standard-4` (4 vCPU, 16 GB RAM, 1x NVIDIA L4 24 GB VRAM) on **Ubuntu 24.04 LTS** (`$0` OS license, native Antigravity SSH support, native Sunshine NVENC AV1/HEVC streaming, Unity 6.3 LTS Linux Editor, Blender 5.2 LTS).
  - Network egress protection: Always use `--network-tier=STANDARD` (200 GiB/month free egress) + AV1/HEVC capped at 6-10 Mbps.
  - Auto-shutdown: Idle watchdog (30m) + GCP Instance Schedule nightly cutoff (`02:00 ICT`).
- **Google Colab Headless Compute (`2,000 CCU/month`):**
  - Used for all heavy headless batch jobs: Blender Cycles/OptiX renders, Blender EEVEE sprite batch renders, texture/lightmap baking, batch `.fbx`/`.glb` exports via `bpy`, and Unity ML-Agents GPU training (T4 / L4 / A100 / H100).
  - Mandatory safety rule: Every Colab notebook/script MUST wrap execution in `try ... finally` that copies outputs from local `/content/work` to Google Drive, flushes I/O (`os.sync()`), and executes `from google.colab import runtime; runtime.unassign()`.
- **Cloud Storage (`30 TB Google Drive`):**
  - Stores raw archives (`work/`, AssetBundles), `art-source/`, Colab job queues (`inbox/`, `outbox/`), published media mirrors, and backups.
  - NEVER place an active Unity `Library/`, `Temp/`, `Obj/`, or `node_modules/` directory directly on a Google Drive FUSE mount.
- **AI Coding Agents:** Antigravity (App / CLI / SSH / Remote Agents), Jules, and Gemini CLI integrated via GitHub Private Repository.

## 2. Canonical Cloud Paths (Use Across C#, Python `bpy`, Shell & Colab Scripts)

All new scripts (Unity C#, Blender Python `bpy`, Colab notebooks, shell automation) MUST read paths from environment variables with these cloud-native defaults (no hardcoded Windows `E:\...` paths):

| Logical Root | Env Variable | GCE Ubuntu VM Default | Google Colab Default | GCE Windows VM Fallback |
|---|---|---|---|---|
| Git Repo Root | `CLOUD_REPO_ROOT` | `/home/$USER/repos/hiep-khach-hanh` | `/content/repos/hiep-khach-hanh` | `C:\repos\hiep-khach-hanh` |
| Google Drive Cloud Root | `CLOUD_DRIVE_ROOT` | `/mnt/gdrive/HiepKhachHanh_Cloud` | `/content/drive/MyDrive/HiepKhachHanh_Cloud` | `G:\My Drive\HiepKhachHanh_Cloud` |
| Fast Local Scratch (NVMe/SSD) | `CLOUD_SCRATCH_DIR` | `/home/$USER/work_scratch` | `/content/work` | `C:\work_scratch` |
| Raw Archives & Bundles | `WUXIA_BUNDLES_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/bundles` | `$CLOUD_DRIVE_ROOT/00_raw_archives/bundles` | `%CLOUD_DRIVE_ROOT%\00_raw_archives\bundles` |
| Art Source (`.blend`/audio) | `CLOUD_ART_SOURCE` | `$CLOUD_DRIVE_ROOT/01_art_source` | `$CLOUD_DRIVE_ROOT/01_art_source` | `%CLOUD_DRIVE_ROOT%\01_art_source` |
| Colab Job Inbox/Outbox | `CLOUD_COLAB_JOBS` | `$CLOUD_DRIVE_ROOT/02_colab_jobs` | `$CLOUD_DRIVE_ROOT/02_colab_jobs` | `%CLOUD_DRIVE_ROOT%\02_colab_jobs` |
| Published Asset Mirror | `CLOUD_ASSETS_MIRROR` | `$CLOUD_DRIVE_ROOT/03_published_assets` | `$CLOUD_DRIVE_ROOT/03_published_assets` | `%CLOUD_DRIVE_ROOT%\03_published_assets` |

## 3. Blender & Unity Headless Conventions
- **Blender LTS Target:** Blender 5.2 LTS (`blender -b <file> -P <script> -- --cycles-device OPTIX` for Cycles/OptiX; EGL/Vulkan verification required for EEVEE headless).
- **Unity LTS Target:** Unity 6.3 LTS Linux Editor (`-batchmode` without `-nographics` when `Graphics.Blit` is required in `BakeWuxiaShowcase.cs`; with `-nographics` for pure ML-Agents training Linux server builds).
- **I/O Staging Rule:** In Colab and GCE batch jobs, always stage inputs into `$CLOUD_SCRATCH_DIR`, execute heavy read/write locally, and sync final artifacts back to `$CLOUD_DRIVE_ROOT` before terminating.
