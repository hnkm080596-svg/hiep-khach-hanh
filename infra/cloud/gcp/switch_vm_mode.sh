#!/usr/bin/env bash
# Safely switches the Headless Agent VM between CPU Spot (e2-standard-4, ~$0.05/hr)
# and GPU L4 Spot (g2-standard-4, ~$0.52/hr) while preserving 100% of the persistent boot disk.
#
# Why recreate the VM shell instead of set-machine-type:
#   GCP e2 uses SCSI while g2 (NVIDIA L4) uses NVMe + integrated GPU; GCP forbids direct
#   set-machine-type across e2 <-> g2. Ubuntu 24.04 boots cleanly on both interfaces via UUID.
#
# Usage:
#   ./switch_vm_mode.sh cpu [path/to/cloud.env]
#   ./switch_vm_mode.sh gpu [path/to/cloud.env]
set -euo pipefail

MODE="${1:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${2:-${SCRIPT_DIR}/cloud.env}"

if [[ "${MODE}" != "cpu" && "${MODE}" != "gpu" ]]; then
  echo "Usage: $0 <cpu|gpu> [path/to/cloud.env]"
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "[ERROR] Missing config file: ${ENV_FILE}"
  exit 1
fi

# shellcheck disable=SC1090
source "${ENV_FILE}"

VM_DISK_NAME="${VM_DISK_NAME:-hkh-agent-disk}"
TARGET_TYPE="${VM_CPU_MACHINE_TYPE:-e2-standard-4}"
if [[ "${MODE}" == "gpu" ]]; then
  TARGET_TYPE="${VM_GPU_MACHINE_TYPE:-g2-standard-4}"
fi

gcloud config set project "${GCP_PROJECT_ID}" >/dev/null

# Verify persistent boot disk exists before touching the VM
if ! gcloud compute disks describe "${VM_DISK_NAME}" --zone="${GCP_ZONE}" >/dev/null 2>&1; then
  echo "[ERROR] Persistent boot disk '${VM_DISK_NAME}' not found in ${GCP_ZONE}. Aborting."
  exit 1
fi

if gcloud compute instances describe "${VM_NAME}" --zone="${GCP_ZONE}" >/dev/null 2>&1; then
  CURRENT_TYPE="$(gcloud compute instances describe "${VM_NAME}" --zone="${GCP_ZONE}" --format='value(machineType.basename())')"
  if [[ "${CURRENT_TYPE}" == "${TARGET_TYPE}" ]]; then
    echo "[INFO] VM ${VM_NAME} is already '${TARGET_TYPE}'. Ensuring it is started..."
    gcloud compute instances start "${VM_NAME}" --zone="${GCP_ZONE}"
    exit 0
  fi

  echo "==> Safety lock: enforcing auto-delete=no on boot disk ${VM_DISK_NAME}..."
  gcloud compute instances set-disk-auto-delete "${VM_NAME}" \
    --zone="${GCP_ZONE}" \
    --disk="${VM_DISK_NAME}" \
    --no-auto-delete

  echo "==> Stopping VM ${VM_NAME} cleanly before swapping machine shell (${CURRENT_TYPE} -> ${TARGET_TYPE})..."
  gcloud compute instances stop "${VM_NAME}" --zone="${GCP_ZONE}" --quiet || true

  echo "==> Detaching shell (preserving boot disk ${VM_DISK_NAME})..."
  gcloud compute instances delete "${VM_NAME}" \
    --zone="${GCP_ZONE}" \
    --keep-disks=boot \
    --quiet
fi

echo "==> Creating ${VM_NAME} in ${MODE^^} mode (${TARGET_TYPE}, Spot, ${GCP_NETWORK_TIER} tier)..."
if ! gcloud compute instances create "${VM_NAME}" \
  --zone="${GCP_ZONE}" \
  --machine-type="${TARGET_TYPE}" \
  --provisioning-model=SPOT \
  --instance-termination-action=STOP \
  --maintenance-policy=TERMINATE \
  --network-interface="network-tier=${GCP_NETWORK_TIER},subnet=default" \
  --disk="name=${VM_DISK_NAME},device-name=${VM_DISK_NAME},mode=rw,boot=yes,auto-delete=no" \
  --tags="headless-agent-vm" \
  --resource-policies="${SCHEDULE_NAME}" \
  --scopes="https://www.googleapis.com/auth/cloud-platform" \
  --metadata="enable-oslogin=FALSE,idle-timeout-minutes=${IDLE_TIMEOUT_MINUTES}"; then
  echo ""
  echo "[ERROR] Failed to create ${VM_NAME} in ${MODE^^} mode (${TARGET_TYPE})."
  echo "        Your persistent disk '${VM_DISK_NAME}' is 100% SAFE and intact."
  if [[ "${MODE}" == "gpu" ]]; then
    echo "        Spot NVIDIA L4 may be temporarily out of stock in ${GCP_ZONE} or quota is still 0."
    echo "        Recover immediately in CPU mode by running: $0 cpu ${ENV_FILE}"
  fi
  exit 1
fi

echo ""
echo "[OK] Switched ${VM_NAME} to ${MODE^^} mode (${TARGET_TYPE}). All files, Unity, Blender & caches preserved!"
echo "     SSH: gcloud compute ssh ${VM_NAME} --zone=${GCP_ZONE}"
