#!/usr/bin/env bash
# One-time bootstrap for Ubuntu 24.04 LTS GCE Spot GPU Workstation (NVIDIA L4).
# Installs: NVIDIA drivers + NVENC, headless Xorg + XFCE, Sunshine, Tailscale,
# Blender 5.2 LTS, Unity Hub, Node.js 24, gh CLI, rclone Drive mount, and Idle Watchdog.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_USER="${SUDO_USER:-$USER}"
TARGET_HOME="$(eval echo "~${TARGET_USER}")"

BLENDER_VERSION="${BLENDER_VERSION:-5.2.0}"
NODE_MAJOR="${NODE_MAJOR:-24}"
RCLONE_REMOTE_NAME="${RCLONE_REMOTE_NAME:-gdrive}"
DRIVE_ROOT_FOLDER="${DRIVE_ROOT_FOLDER:-HiepKhachHanh_Cloud}"
DRIVE_MOUNT_POINT="/mnt/gdrive/${DRIVE_ROOT_FOLDER}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "[INFO] Re-running with sudo..."
  exec sudo -E bash "$0" "$@"
fi

echo "==> [1/9] System update & core build/graphics packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y \
  curl wget git jq unzip tar xz-utils ca-certificates gnupg lsb-release \
  build-essential python3 python3-pip python3-venv \
  xserver-xorg x11-xserver-utils xinit xfce4 xfce4-goodies lightdm dbus-x11 \
  libvulkan1 vulkan-tools libglvnd0 mesa-utils \
  libssl-dev libayatana-appindicator3-1 fuse3 rclone

echo "==> [2/9] Installing proprietary NVIDIA driver (CUDA/OptiX/NVENC)"
apt-get install -y ubuntu-drivers-common
if ! command -v nvidia-smi >/dev/null 2>&1; then
  ubuntu-drivers install --gpgpu || ubuntu-drivers autoinstall
fi

echo "==> [3/9] Configuring headless virtual 1080p display for NVIDIA L4 (Xorg)"
if command -v nvidia-xconfig >/dev/null 2>&1; then
  nvidia-xconfig --enable-all-gpus --preserve-busid --allow-empty-initial-configuration \
    --use-display-device=None --virtual=1920x1080 || true
fi
mkdir -p /etc/X11/xorg.conf.d
cat >/etc/X11/xorg.conf.d/10-headless-nvidia.conf <<'EOF'
Section "Monitor"
    Identifier     "Monitor0"
    HorizSync       28.0 - 80.0
    VertRefresh     48.0 - 75.0
    Modeline       "1920x1080_60.00"  173.00  1920 2048 2248 2576  1080 1083 1088 1120 -hsync +vsync
EndSection

Section "Screen"
    Identifier     "Screen0"
    Device         "Device0"
    Monitor        "Monitor0"
    DefaultDepth    24
    Option         "AllowEmptyInitialConfiguration" "True"
    Option         "UseDisplayDevice" "None"
    Option         "ConnectedMonitor" "DFP-0"
    Option         "ModeValidation" "NoDFPNativeResolutionCheck,NoVirtualSizeCheck,NoMaxPClkCheck,NoHorizSyncCheck,NoVertRefreshCheck,NoWidthAlignmentCheck"
    SubSection     "Display"
        Depth       24
        Modes      "1920x1080_60.00"
    EndSubSection
EndSection
EOF

# Configure LightDM autologin so Xorg + XFCE start immediately on Spot VM boot
mkdir -p /etc/lightdm/lightdm.conf.d
cat >/etc/lightdm/lightdm.conf.d/50-autologin.conf <<EOF
[Seat:*]
autologin-user=${TARGET_USER}
autologin-user-timeout=0
user-session=xfce
EOF

echo "==> [4/9] Installing Tailscale (zero-port encrypted WireGuard VPN)"
if ! command -v tailscale >/dev/null 2>&1; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable tailscaled

echo "==> [5/9] Installing Sunshine (NVENC AV1/HEVC streaming host for Moonlight)"
if ! command -v sunshine >/dev/null 2>&1; then
  SUNSHINE_DEB="/tmp/sunshine-ubuntu-24.04-amd64.deb"
  curl -fsSL "https://github.com/LizardByte/Sunshine/releases/latest/download/sunshine-ubuntu-24.04-amd64.deb" \
    -o "${SUNSHINE_DEB}"
  apt-get install -y "${SUNSHINE_DEB}" || (apt-get -f install -y && apt-get install -y "${SUNSHINE_DEB}")
  rm -f "${SUNSHINE_DEB}"
fi
setcap cap_sys_admin+p "$(readlink -f "$(which sunshine)")" || true

# Configure Sunshine autostart for XFCE desktop session
mkdir -p "${TARGET_HOME}/.config/autostart"
cat >"${TARGET_HOME}/.config/autostart/sunshine.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Sunshine Stream Host
Exec=/usr/bin/sunshine
X-GNOME-Autostart-enabled=true
EOF
chown -R "${TARGET_USER}:${TARGET_USER}" "${TARGET_HOME}/.config"

echo "==> [6/9] Installing Node.js ${NODE_MAJOR}.x LTS & GitHub CLI (gh)"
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

echo "==> [7/9] Installing Blender ${BLENDER_VERSION} LTS & Unity Hub"
BLENDER_DIR="/opt/blender-${BLENDER_VERSION}"
if [[ ! -d "${BLENDER_DIR}" ]]; then
  BLENDER_MAJOR_MINOR="$(echo "${BLENDER_VERSION}" | cut -d. -f1,2)"
  BLENDER_TAR="/tmp/blender-${BLENDER_VERSION}-linux-x64.tar.xz"
  BLENDER_URL="https://download.blender.org/release/Blender${BLENDER_MAJOR_MINOR}/blender-${BLENDER_VERSION}-linux-x64.tar.xz"
  echo "Downloading ${BLENDER_URL}..."
  if curl -fL "${BLENDER_URL}" -o "${BLENDER_TAR}"; then
    mkdir -p "${BLENDER_DIR}"
    tar -xf "${BLENDER_TAR}" -C "${BLENDER_DIR}" --strip-components=1
    ln -sf "${BLENDER_DIR}/blender" /usr/local/bin/blender
    rm -f "${BLENDER_TAR}"
  else
    echo "[WARN] Could not download Blender ${BLENDER_VERSION} directly. Check latest patch version at https://download.blender.org/release/"
  fi
fi

if ! command -v unityhub >/dev/null 2>&1; then
  wget -qO - https://hub.unity3d.com/linux/keys/public \
    | gpg --dearmor | tee /usr/share/keyrings/Unity_Technologies_ApS.gpg >/dev/null
  echo "deb [signed-by=/usr/share/keyrings/Unity_Technologies_ApS.gpg] https://hub.unity3d.com/linux/repos/deb stable main" \
    >/etc/apt/sources.list.d/unityhub.list
  apt-get update -y
  apt-get install -y unityhub || echo "[WARN] Unity Hub install skipped; install manually from Unity docs."
fi

echo "==> [8/9] Setting up 30 TB Google Drive rclone mount & canonical cloud folders"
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
ExecStart=/usr/bin/rclone mount ${RCLONE_REMOTE_NAME}:${DRIVE_ROOT_FOLDER} ${DRIVE_MOUNT_POINT} \\
  --vfs-cache-mode full \\
  --vfs-cache-max-size 20G \\
  --vfs-cache-max-age 24h \\
  --vfs-write-back 10s \\
  --dir-cache-time 5m \\
  --cache-dir ${TARGET_HOME}/.cache/rclone \\
  --allow-other
ExecStop=/bin/fusermount3 -uz ${DRIVE_MOUNT_POINT}
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

# Spot VM preemption shutdown hook (flushes rclone VFS write-back within 30s ACPI window)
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

# Export canonical Cloud environment variables for all interactive shells
cat >/etc/profile.d/hiep-khach-hanh-cloud.sh <<EOF
export CLOUD_REPO_ROOT="${TARGET_HOME}/repos/hiep-khach-hanh"
export CLOUD_DRIVE_ROOT="${DRIVE_MOUNT_POINT}"
export CLOUD_SCRATCH_DIR="${TARGET_HOME}/work_scratch"
export WUXIA_BUNDLES_DIR="${DRIVE_MOUNT_POINT}/00_raw_archives/bundles"
export CLOUD_ART_SOURCE="${DRIVE_MOUNT_POINT}/01_art_source"
export CLOUD_COLAB_JOBS="${DRIVE_MOUNT_POINT}/02_colab_jobs"
export CLOUD_ASSETS_MIRROR="${DRIVE_MOUNT_POINT}/03_published_assets"
EOF

echo "==> [9/9] Installing Auto-Shutdown Idle Watchdog (30 min default)"
install -m 0755 "${SCRIPT_DIR}/idle_watchdog.sh" /usr/local/bin/cloud-idle-watchdog.sh

cat >/etc/systemd/system/cloud-idle-watchdog.service <<'EOF'
[Unit]
Description=Check VM activity and shut down when idle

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
echo "BOOTSTRAP COMPLETE! REBOOT REQUIRED FOR NVIDIA DRIVER + HEADLESS XORG."
echo "========================================================================"
echo "Next steps after reboot:"
echo "  1. Run: sudo tailscale up            (connect VM to your private Tailscale network)"
echo "  2. Run: rclone config                (add remote named '${RCLONE_REMOTE_NAME}' -> Google Drive)"
echo "  3. Run: sudo systemctl enable --now gdrive-rclone.service"
echo "  4. Pair Moonlight on Windows Thin Client to https://<TAILSCALE_IP>:47990"
echo "     (Set Sunshine encoder to NVENC AV1/HEVC, Moonlight bitrate 6-10 Mbps!)"
echo "  5. Install Unity 6.3 LTS inside Unity Hub, and connect Antigravity App via SSH Host!"
echo ""
echo "Run 'sudo reboot' now."
