#!/usr/bin/env bash
# Auto-shutdown idle watchdog for Headless Agent-Only GCE Spot VM (CPU or GPU mode).
# Monitors interactive SSH, active Antigravity SSH/CLI activity, pipeline workloads, and GPU load.
# Prevents premature shutdown while an AI agent is thinking/waiting for API responses,
# while still shutting down abandoned sessions after IDLE_TIMEOUT_MINUTES (default 15m).
set -euo pipefail

IDLE_TIMEOUT_MINUTES="${IDLE_TIMEOUT_MINUTES:-15}"
CHECK_INTERVAL_MINUTES="${CHECK_INTERVAL_MINUTES:-5}"
GPU_BUSY_THRESHOLD_PCT="${GPU_BUSY_THRESHOLD_PCT:-8}"
STATE_FILE="/run/cloud-idle-minutes"
LOG_FILE="/var/log/cloud-idle-watchdog.log"

log() {
  printf '%s [idle-watchdog] %s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$*" >> "${LOG_FILE}"
}

# Read custom timeout from GCE metadata if configured
if META_TIMEOUT="$(curl -sf -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/attributes/idle-timeout-minutes" 2>/dev/null)"; then
  if [[ "${META_TIMEOUT}" =~ ^[0-9]+$ ]] && (( META_TIMEOUT >= 10 )); then
    IDLE_TIMEOUT_MINUTES="${META_TIMEOUT}"
  fi
fi

is_active() {
  # Signal 1: Active interactive SSH terminal (PTS)
  if who | grep -q 'pts/'; then
    echo "ssh-pts-session"
    return 0
  fi

  # Signal 2: Active Antigravity SSH / CLI session (checks actual transcript or repo/scratch writes
  # within timeout and EXCLUDES idle daemon heartbeat *.log files so Remote Control daemon never blocks shutdown)
  if ss -Htn state established '( sport = :22 )' 2>/dev/null | grep -q . || pgrep -f "antigravity|agy" >/dev/null 2>&1; then
    local agy_cpu
    agy_cpu="$(ps -eo pcpu,args | awk '/antigravity|agy/ && !/awk/ {sum+=$1} END {printf "%d", sum+0}')"
    if (( agy_cpu >= 3 )); then
      echo "antigravity-cpu(${agy_cpu}%)"
      return 0
    fi
    if find /home -maxdepth 6 \( -name 'transcript*.jsonl' -o -path '*/repos/*' -o -path '*/work_scratch/*' \) \
      ! -name '*.log' ! -path '*/log/*' ! -path '*/.git/*' \
      -type f -mmin "-${IDLE_TIMEOUT_MINUTES}" 2>/dev/null | grep -q .; then
      echo "antigravity-recent-work"
      return 0
    fi
  fi

  # Signal 3: Active Blender, Unity batchmode, Node/Vitest/Playwright, Python extraction, or rclone transfer
  if pgrep -f '(^|/)blender(\s|$)|Unity.*-batchmode|unity-editor|vitest|vite|playwright|UnityPy|pack_gulong|build_all_11|rclone (copy|sync)' >/dev/null 2>&1; then
    echo "agent-workload-running"
    return 0
  fi

  # Signal 4: NVIDIA GPU busy (only when running in GPU mode)
  if [[ -e /dev/nvidia0 ]] && command -v nvidia-smi >/dev/null 2>&1; then
    local gpu_util
    gpu_util="$(nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>/dev/null | head -n1 | tr -d ' ')"
    if [[ "${gpu_util}" =~ ^[0-9]+$ ]] && (( gpu_util >= GPU_BUSY_THRESHOLD_PCT )); then
      echo "gpu-active(${gpu_util}%)"
      return 0
    fi
  fi

  return 1
}

if REASON="$(is_active)"; then
  echo "0" > "${STATE_FILE}"
  log "ACTIVE (${REASON}) - idle counter reset to 0/${IDLE_TIMEOUT_MINUTES}m."
  exit 0
fi

PREV_IDLE=0
if [[ -f "${STATE_FILE}" ]]; then
  PREV_IDLE="$(cat "${STATE_FILE}" 2>/dev/null || echo 0)"
fi
NEXT_IDLE=$(( PREV_IDLE + CHECK_INTERVAL_MINUTES ))
echo "${NEXT_IDLE}" > "${STATE_FILE}"
log "IDLE (${NEXT_IDLE}/${IDLE_TIMEOUT_MINUTES}m)."

if (( NEXT_IDLE >= IDLE_TIMEOUT_MINUTES )); then
  log "Idle limit reached (${NEXT_IDLE}m >= ${IDLE_TIMEOUT_MINUTES}m). Flushing I/O and shutting down VM."
  sync
  systemctl poweroff
fi
