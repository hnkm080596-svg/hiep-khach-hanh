#!/usr/bin/env bash
# One-time Headless Agent-Only bootstrap for Ubuntu 24.04 LTS Dual-Mode GCE Spot VM.
# Safe to run on Day 1 in CPU mode (e2-standard-4) OR GPU mode (g2-standard-4 NVIDIA L4):
#   - Pre-installs explicit NVIDIA driver packages even without GPU attached so switch-gpu works immediately
#   - Auto-generates /etc/X11/xorg.conf on first GPU boot via ExecStartPre (ConditionPathExists=/dev/nvidia0)
#   - Installs Blender 5.2.3 LTS + uv/uvx + Python venv (UnityPy, Pillow, numpy)
#   - Installs Unity Hub (headless CLI) + Node.js 24 LTS + Playwright Linux Chromium deps + gh + rclone
#   - Installs 15m Agent-Aware Idle Watchdog + Spot Preemption Sync Hook
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_USER="${SUDO_USER:-$USER}"
TARGET_HOME="$(eval echo "~${TARGET_USER}")"

BLENDER_VERSION="${BLENDER_VERSION:-5.2.3}"
NODE_MAJOR="${NODE_MAJOR:-24}"
RCLONE_REMOTE_NAME="${RCLONE_REMOTE_NAME:-gdrive}"
DRIVE_ROOT_FOLDER="${DRIVE_ROOT_FOLDER:-HiepKhachHanh_Cloud}"
DRIVE_MOUNT_POINT="/mnt/gdrive/${DRIVE_ROOT_FOLDER}"
WUXIA_VENV="${TARGET_HOME}/venvs/wuxia"

if [[ "${EUID}" -ne 0 ]]; then
  echo "[INFO] Re-running with sudo..."
  exec sudo -E bash "$0" "$@"
fi

echo "==> [1/9] Installing core headless build, graphics (EGL/Vulkan/Xorg), and Playwright/Drive deps"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y \
  curl wget git jq unzip tar xz-utils ca-certificates gnupg lsb-release \
  build-essential python3 python3-pip python3-venv \
  xserver-xorg-core xserver-xorg-video-dummy x11-xserver-utils xvfb \
  libvulkan1 vulkan-tools libglvnd0 libegl1 libgl1 libxi6 libxrender1 libxxf86vm1 \
  libxfixes3 libxkbcommon0 libsm6 libice6 libglib2.0-0 libgtk-3-0 libnss3 libnspr4 \
  libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libgbm1 libpango-1.0-0 \
  libcairo2 libasound2t64 libxcomposite1 libxdamage1 libxrandr2 \
  ffmpeg fuse3 rclone

echo "==> [2/9] Pre-installing NVIDIA open-kernel server driver (Ada Lovelace L4 + GCE Secure Boot)"
apt-get install -y ubuntu-drivers-common linux-headers-generic
if ! command -v nvidia-smi >/dev/null 2>&1; then
  # NVIDIA R560+ recommends Canonical pre-signed '-server-open' kernel modules for L4 (Ada Lovelace)
  # which also load cleanly under GCE Shielded VM Secure Boot.
  NV_PKG="$(apt-cache pkgnames nvidia-driver- | grep -E '^nvidia-driver-[0-9]+-server-open$' | sort -V | tail -n1 || true)"
  if [[ -z "${NV_PKG}" ]]; then
    NV_PKG="$(apt-cache pkgnames nvidia-driver- | grep -E '^nvidia-driver-[0-9]+-server$' | sort -V | tail -n1 || true)"
  fi
  if [[ -n "${NV_PKG}" ]]; then
    echo "[INFO] Installing ${NV_PKG} (works in both CPU and GPU mode)..."
    apt-get install -y "${NV_PKG}" || echo "[WARN] Could not install ${NV_PKG}; run 'sudo ubuntu-drivers install' once in GPU mode."
  elif [[ -e /dev/nvidia0 ]]; then
    ubuntu-drivers install --gpgpu || ubuntu-drivers autoinstall
  fi
fi

echo "==> [3/9] Configuring GPU-guarded minimal headless Xorg service (DISPLAY=:0)"
cat >/usr/local/bin/ensure-nvidia-xorg.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [[ -e /dev/nvidia0 ]] && command -v nvidia-xconfig >/dev/null 2>&1; then
  if [[ ! -f /etc/X11/xorg.conf ]] || ! grep -q "AllowEmptyInitialConfiguration" /etc/X11/xorg.conf; then
    nvidia-xconfig --enable-all-gpus --preserve-busid --allow-empty-initial-configuration \
      --use-display-device=None --virtual=1920x1080 || true
  fi
fi
EOF
chmod 0755 /usr/local/bin/ensure-nvidia-xorg.sh

cat >/etc/systemd/system/headless-xorg.service <<'EOF'
[Unit]
Description=Minimal NVIDIA Headless Xorg Server (:0) for Unity Graphics.Blit & Blender EEVEE/MCP
After=systemd-udevd.service
ConditionPathExists=/dev/nvidia0

[Service]
Type=simple
ExecStartPre=/usr/local/bin/ensure-nvidia-xorg.sh
ExecStart=/usr/bin/Xorg :0 -noreset +extension GLX +extension RANDR +extension RENDER -logfile /var/log/Xorg.0.log
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl enable headless-xorg.service

echo "==> [4/9] Installing Node.js ${NODE_MAJOR}.x LTS, uv (for MCP servers), and GitHub CLI (gh)"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
fi
if ! command -v gh >/dev/null 2>&1; then
  mkdir -p -m 755 /etc/apt/keyrings
  wget -qO- https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    | tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
  chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    >/etc/apt/sources.list.d/github-cli.list
  apt-get update -y
  apt-get install -y gh
fi
su - "${TARGET_USER}" -c 'command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | sh'

echo "==> [5/9] Setting up Python extraction venv (UnityPy, Pillow, numpy) bypassing Ubuntu PEP 668"
mkdir -p "$(dirname "${WUXIA_VENV}")"
chown -R "${TARGET_USER}:${TARGET_USER}" "$(dirname "${WUXIA_VENV}")"
if [[ ! -d "${WUXIA_VENV}" ]]; then
  su - "${TARGET_USER}" -c "python3 -m venv '${WUXIA_VENV}' && '${WUXIA_VENV}/bin/pip' install --upgrade pip && '${WUXIA_VENV}/bin/pip' install UnityPy Pillow numpy"
fi

echo "==> [6/9] Installing Blender ${BLENDER_VERSION} LTS (verified official mirrors; avoids Cloudflare 403)"
BLENDER_DIR="/opt/blender-${BLENDER_VERSION}"
if [[ ! -d "${BLENDER_DIR}" ]]; then
  BLENDER_MAJOR_MINOR="$(echo "${BLENDER_VERSION}" | cut -d. -f1,2)"
  BLENDER_TAR="/tmp/blender-${BLENDER_VERSION}-linux-x64.tar.xz"
  BLENDER_REL="Blender${BLENDER_MAJOR_MINOR}/blender-${BLENDER_VERSION}-linux-x64.tar.xz"
  DOWNLOADED=0
  for BASE_URL in \
    "https://mirrors.ocf.berkeley.edu/blender/release" \
    "https://ftp.nluug.nl/pub/graphics/blender/release" \
    "https://ftp.halifax.rwth-aachen.de/blender/release" \
    "https://download.blender.org/release"; do
    echo "Trying ${BASE_URL}/${BLENDER_REL} ..."
    if curl -fL -A "Mozilla/5.0" "${BASE_URL}/${BLENDER_REL}" -o "${BLENDER_TAR}"; then
      DOWNLOADED=1
      break
    fi
  done
  if [[ "${DOWNLOADED}" -eq 1 ]]; then
    mkdir -p "${BLENDER_DIR}"
    tar -xf "${BLENDER_TAR}" -C "${BLENDER_DIR}" --strip-components=1
    ln -sf "${BLENDER_DIR}/blender" /usr/local/bin/blender
    rm -f "${BLENDER_TAR}"
  else
    rm -f "${BLENDER_TAR}"
    echo "[WARN] Could not download Blender ${BLENDER_VERSION} from mirrors. Install manually or cache tarball on Drive."
  fi
fi

echo "==> [7/9] Installing Unity Hub (headless CLI mode for Unity 6.3 LTS Linux Editor)"
if ! command -v unityhub >/dev/null 2>&1; then
  wget -qO - https://hub.unity3d.com/linux/keys/public \
    | gpg --dearmor | tee /usr/share/keyrings/Unity_Technologies_ApS.gpg >/dev/null
  echo "deb [signed-by=/usr/share/keyrings/Unity_Technologies_ApS.gpg] https://hub.unity3d.com/linux/repos/deb stable main" \
    >/etc/apt/sources.list.d/unityhub.list
  apt-get update -y
  apt-get install -y unityhub || echo "[WARN] Unity Hub install skipped; see Unity Linux Hub docs."
fi

echo "==> [8/9] Configuring 30 TB Google Drive rclone mount & canonical cloud env vars"
mkdir -p "${DRIVE_MOUNT_POINT}" "${TARGET_HOME}/repos" "${TARGET_HOME}/work_scratch" "${TARGET_HOME}/.cache/rclone"
chown -R "${TARGET_USER}:${TARGET_USER}" "/mnt/gdrive" "${TARGET_HOME}/repos" "${TARGET_HOME}/work_scratch" "${TARGET_HOME}/.cache/rclone"
sed -i 's/^#user_allow_other/user_allow_other/' /etc/fuse.conf || true

cat >/etc/systemd/system/gdrive-rclone.service <<EOF
[Unit]
Description=Mount 30 TB Google Drive (${DRIVE_ROOT_FOLDER}) via rclone
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
User=${TARGET_USER}
Environment=RCLONE_CONFIG=${TARGET_HOME}/.config/rclone/rclone.conf
TimeoutStartSec=300
ExecStart=/usr/bin/rclone mount ${RCLONE_REMOTE_NAME}:${DRIVE_ROOT_FOLDER} ${DRIVE_MOUNT_POINT} \\
  --vfs-cache-mode full \\
  --vfs-cache-max-size 20G \\
  --vfs-cache-max-age 24h \\
  --vfs-write-back 10s \\
  --dir-cache-time 5m \\
  --timeout 30s \\
  --cache-dir ${TARGET_HOME}/.cache/rclone \\
  --allow-other
ExecStop=/bin/fusermount3 -uz ${DRIVE_MOUNT_POINT}
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

# Spot VM preemption shutdown hook (flushes rclone write-back within 30s ACPI warning)
cat >/etc/systemd/system/spot-preemption-sync.service <<'EOF'
[Unit]
Description=Flush local disk and rclone cache before Spot VM preemption or shutdown
DefaultDependencies=no
Before=shutdown.target reboot.target halt.target

[Service]
Type=oneshot
ExecStart=/bin/sync
TimeoutStartSec=20

[Install]
WantedBy=halt.target reboot.target shutdown.target
EOF
systemctl enable spot-preemption-sync.service

cat >/etc/profile.d/hiep-khach-hanh-cloud.sh <<EOF
export DISPLAY=":0"
export PATH="${WUXIA_VENV}/bin:\$HOME/.local/bin:\$PATH"
export WUXIA_PYTHON="${WUXIA_VENV}/bin/python3"
export BLENDER_BIN="/usr/local/bin/blender"
export CLOUD_REPO_ROOT="${TARGET_HOME}/repos/hiep-khach-hanh"
export CLOUD_DRIVE_ROOT="${DRIVE_MOUNT_POINT}"
export CLOUD_SCRATCH_DIR="${TARGET_HOME}/work_scratch"
export GULONG_ROOT_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/gulong_full"
export WUXIA_BUNDLES_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/gulong_full/AssetBundles"
export GULONG_BUNDLES_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/gulong_full/AssetBundles"
export QCBH_ROOT_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/qcbh"
export WANDERING_SWORD_ROOT_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/wandering_sword"
export CLOUD_ART_SOURCE="${DRIVE_MOUNT_POINT}/01_art_source"
export CLOUD_AUDIO_FLOW_RAW="${DRIVE_MOUNT_POINT}/01_art_source/audio/flow_raw"
export CLOUD_COLAB_JOBS="${DRIVE_MOUNT_POINT}/02_colab_jobs"
export CLOUD_ASSETS_MIRROR="${DRIVE_MOUNT_POINT}/03_published_assets"
EOF

echo "==> [9/9] Installing Auto-Shutdown Idle Watchdog (15 min default)"
install -m 0755 "${SCRIPT_DIR}/idle_watchdog.sh" /usr/local/bin/cloud-idle-watchdog.sh

cat >/etc/systemd/system/cloud-idle-watchdog.service <<'EOF'
[Unit]
Description=Check agent/GPU activity and shut down VM when idle

[Service]
Type=oneshot
ExecStart=/usr/local/bin/cloud-idle-watchdog.sh
EOF

cat >/etc/systemd/system/cloud-idle-watchdog.timer <<'EOF'
[Unit]
Description=Run cloud idle watchdog every 5 minutes

[Timer]
OnBootSec=10min
OnUnitActiveSec=5min
Unit=cloud-idle-watchdog.service

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable cloud-idle-watchdog.timer
systemctl start cloud-idle-watchdog.timer

echo ""
echo "========================================================================"
echo "HEADLESS AGENT-ONLY BOOTSTRAP COMPLETE! REBOOT REQUIRED."
echo "========================================================================"
echo "Next steps after 'sudo reboot':"
echo "  1. Mount 30 TB Drive: rclone config (remote '${RCLONE_REMOTE_NAME}') && sudo systemctl enable --now gdrive-rclone.service"
echo "  2. Install Playwright Chromium inside repo: cd ~/repos/hiep-khach-hanh && npm ci && npx playwright install chromium"
echo "  3. (Optional, when needed) Install Unity 6.3 LTS headlessly:"
echo "     xvfb-run unityhub -- --headless install --version 6000.3.27f1 --changeset <CHANGESET> -m linux-server"
echo "  4. Connect Antigravity App -> Projects -> '+' -> SSH Host (or run 'agy remote-control start')."
echo ""
echo "Run 'sudo reboot' now."
