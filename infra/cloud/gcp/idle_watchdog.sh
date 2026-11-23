#!/usr/bin/env bash
# Auto-shutdown idle watchdog for GCE GPU Spot VM.
# Checks 3 activity signals: Moonlight/Sunshine streaming, SSH/Antigravity sessions, and GPU utilization.
# Shuts down the VM gracefully after IDLE_TIMEOUT_MINUTES of continuous inactivity.
set -euo pipefail

IDLE_TIMEOUT_MINUTES="${IDLE_TIMEOUT_MINUTES:-30}"
CHECK_INTERVAL_MINUTES="${CHECK_INTERVAL_MINUTES:-5}"
GPU_BUSY_THRESHOLD_PCT="${GPU_BUSY_THRESHOLD_PCT:-10}"
STATE_FILE="/run/cloud-idle-minutes"
LOG_FILE="/var/log/cloud-idle-watchdog.log"

log() {
  printf '%s [idle-watchdog] %s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$*" >> "${LOG_FILE}"
}

is_active() {
  # Signal 1: Active interactive SSH / PTS login sessions
  if who | grep -q 'pts/'; then
    echo "ssh-session"
    return 0
  fi

  # Signal 2: Active Antigravity hub server child worker or active agy CLI process
  if pgrep -f "antigravity|agy" >/dev/null 2>&1; then
    # Only count Antigravity as active if it has active network connections or high CPU (>5%)
    local agy_cpu
    agy_cpu="$(ps -eo pcpu,comm | awk '/antigravity|agy/ {sum+=$1} END {printf "%d", sum+0}')"
    if (( agy_cpu >= 5 )); then
      echo "antigravity-busy(${agy_cpu}%)"
      return 0
    fi
  fi

  # Signal 3: Active Sunshine -> Moonlight media stream (UDP ports 47998-48000 / TCP 47989)
  if ss -Htunp 2>/dev/null | grep -E ':(47989|47998|47999|48000)\b' | grep -q 'ESTAB\|sunshine'; then
    # Verify actual established RTSP/control or active UDP packets from sunshine
    if ss -Htn 2>/dev/null | awk '$1 == "ESTAB" && ($4 ~ /:47989$/ || $4 ~ /:48010$/)' | grep -q .; then
      echo "moonlight-stream"
      return 0
    fi
  fi

  # Signal 4: NVIDIA GPU busy (Unity baking, Blender render, or heavy viewport)
  if command -v nvidia-smi >/dev/null 2>&1; then
    local gpu_util
    gpu_util="$(nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>/dev/null | head -n1 | tr -d ' ')"
    if [[ "${gpu_util}" =~ ^[0-9]+$ ]] && (( gpu_util >= GPU_BUSY_THRESHOLD_PCT )); then
      echo "gpu-active(${gpu_util}%)"
      return 0
    fi
  fi

  # Signal 5: Active Blender / Unity headless batch job
  if pgrep -x "blender" >/dev/null 2>&1 || pgrep -f "Unity.*-batchmode" >/dev/null 2>&1; then
    echo "headless-render-or-bake"
    return 0
  fi

  return 1
}

# Read custom timeout from GCE metadata if configured
if META_TIMEOUT="$(curl -sf -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/attributes/idle-timeout-minutes" 2>/dev/null)"; then
  if [[ "${META_TIMEOUT}" =~ ^[0-9]+$ ]] && (( META_TIMEOUT >= 10 )); then
    IDLE_TIMEOUT_MINUTES="${META_TIMEOUT}"
  fi
fi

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
