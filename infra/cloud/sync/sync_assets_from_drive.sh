#!/usr/bin/env bash
# Syncs heavy binary assets between 30 TB Google Drive and local GCE VM SSD workspace.
# NEVER syncs Unity Library/, Temp/, Obj/, Logs/, or .git/ to Google Drive.
set -euo pipefail

CLOUD_REPO_ROOT="${CLOUD_REPO_ROOT:-$HOME/repos/hiep-khach-hanh}"
CLOUD_DRIVE_ROOT="${CLOUD_DRIVE_ROOT:-/mnt/gdrive/HiepKhachHanh_Cloud}"
RCLONE_REMOTE="${RCLONE_REMOTE:-gdrive:HiepKhachHanh_Cloud}"

MODE="${1:-pull-assets}"

usage() {
  cat <<'EOF'
Usage: sync_assets_from_drive.sh <command>

Commands:
  pull-assets         Pull 03_published_assets/ from Drive into local repo public/assets/
  push-assets         Push local repo public/assets/ binary updates back to Drive
  pull-colab          Pull Colab job outputs from 02_colab_jobs/outbox/ into local scratch
  master-flow-audio   Master raw Google Flow Music files from 01_art_source/audio/flow_raw/ into public/assets/audio/
  merge-flow-report   Merge a Colab flow-audio-report.json into public/assets/audio/audio-manifest.json
  backup-unity        Snapshot Unity Assets/ProjectSettings/Packages (excludes Library/Temp/Obj/Logs)
EOF
}

case "${MODE}" in
  pull-assets)
    mkdir -p "${CLOUD_REPO_ROOT}/public/assets"
    echo "==> Pulling binary media assets from Drive to ${CLOUD_REPO_ROOT}/public/assets (preserving Git-tracked *.json manifests)..."
    rclone copy "${RCLONE_REMOTE}/03_published_assets" "${CLOUD_REPO_ROOT}/public/assets" \
      --exclude "*.json" --progress --transfers 8 --fast-list
    ;;
  push-assets)
    echo "==> Pushing local public/assets to Drive (03_published_assets) ..."
    rclone copy "${CLOUD_REPO_ROOT}/public/assets" "${RCLONE_REMOTE}/03_published_assets" \
      --progress --transfers 8 --fast-list
    ;;
  pull-colab)
    DEST="${CLOUD_SCRATCH_DIR:-$HOME/work_scratch}/colab_outbox"
    mkdir -p "${DEST}"
    echo "==> Pulling Colab outbox to ${DEST} ..."
    rclone copy "${RCLONE_REMOTE}/02_colab_jobs/outbox" "${DEST}" \
      --progress --transfers 8 --fast-list
    ;;
  master-flow-audio)
    PY_BIN="${WUXIA_PYTHON:-python3}"
    echo "==> Mastering Google Flow raw audio -> ${CLOUD_REPO_ROOT}/public/assets/audio/ ..."
    "${PY_BIN}" "${CLOUD_REPO_ROOT}/infra/cloud/audio/process_flow_audio.py" \
      --repo-root "${CLOUD_REPO_ROOT}" \
      --format both \
      --manifest-format ogg \
      --crossfade-sec 2.0 \
      --sync-drive-mirror
    ;;
  merge-flow-report)
    PY_BIN="${WUXIA_PYTHON:-python3}"
    REPORT_PATH="${2:-${CLOUD_DRIVE_ROOT}/03_published_assets/audio/flow-audio-report.json}"
    MANIFEST_FMT="${3:-ogg}"
    echo "==> Merging Flow audio report (${REPORT_PATH}) into ${CLOUD_REPO_ROOT}/public/assets/audio/audio-manifest.json (format=${MANIFEST_FMT}) ..."
    "${PY_BIN}" "${CLOUD_REPO_ROOT}/infra/cloud/audio/process_flow_audio.py" \
      --repo-root "${CLOUD_REPO_ROOT}" \
      --merge-report "${REPORT_PATH}" \
      --manifest-format "${MANIFEST_FMT}"
    ;;
  backup-unity)
    UNITY_DIR="${2:-}"
    if [[ -z "${UNITY_DIR}" || ! -d "${UNITY_DIR}" ]]; then
      echo "[ERROR] Provide path to Unity project directory: sync_assets_from_drive.sh backup-unity <unity_project_dir>"
      exit 1
    fi
    STAMP="$(date -u +'%Y%m%d_%H%M%S')"
    PROJ_NAME="$(basename "${UNITY_DIR}")"
    DEST="${RCLONE_REMOTE}/05_backups/unity_${PROJ_NAME}_${STAMP}"
    echo "==> Backing up Unity project (${PROJ_NAME}) excluding Library/Temp/Obj/Logs -> ${DEST}"
    rclone copy "${UNITY_DIR}" "${DEST}" \
      --exclude "/Library/**" \
      --exclude "/Temp/**" \
      --exclude "/Obj/**" \
      --exclude "/Logs/**" \
      --exclude "/Builds/**" \
      --exclude "/UserSettings/**" \
      --exclude "/.git/**" \
      --progress --transfers 8
    ;;
  *)
    usage
    exit 1
    ;;
esac

echo "[OK] Sync completed (${MODE})."
