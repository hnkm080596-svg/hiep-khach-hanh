#!/usr/bin/env bash
# Provisions the persistent boot disk (auto-delete=no) and Headless Agent-Only Spot VM in Singapore.
# Starts in CPU mode (e2-standard-4, ~$0.05/hr) by default so you can launch immediately even
# before NVIDIA L4 GPU quota is approved, then switch to GPU L4 anytime via switch_vm_mode.sh gpu.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${1:-${SCRIPT_DIR}/cloud.env}"
MODE_OVERRIDE="${2:-}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "[ERROR] Missing config file: ${ENV_FILE}"
  echo "Copy cloud.env.example to cloud.env and set GCP_PROJECT_ID first."
  exit 1
fi

# shellcheck disable=SC1090
source "${ENV_FILE}"

if [[ -z "${GCP_PROJECT_ID:-}" || "${GCP_PROJECT_ID}" == "your-gcp-project-id" ]]; then
  echo "[ERROR] Please set a valid GCP_PROJECT_ID in ${ENV_FILE}."
  exit 1
fi

MODE="${MODE_OVERRIDE:-${VM_DEFAULT_MODE:-cpu}}"
if [[ "${MODE}" == "gpu" ]]; then
  MACHINE_TYPE="${VM_GPU_MACHINE_TYPE:-g2-standard-4}"
elif [[ "${MODE}" == "cpu" ]]; then
  MACHINE_TYPE="${VM_CPU_MACHINE_TYPE:-e2-standard-4}"
else
  echo "[ERROR] Invalid mode '${MODE}'. Use 'cpu' or 'gpu'."
  exit 1
fi

VM_DISK_NAME="${VM_DISK_NAME:-hkh-agent-disk}"

echo "==> Configuring gcloud project: ${GCP_PROJECT_ID} (${GCP_REGION}/${GCP_ZONE})"
gcloud config set project "${GCP_PROJECT_ID}"
gcloud config set compute/region "${GCP_REGION}"
gcloud config set compute/zone "${GCP_ZONE}"

echo "==> Enabling Compute Engine API..."
gcloud services enable compute.googleapis.com

# Ensure Compute Engine System Service Agent can execute Instance Schedule stop at 02:00 ICT
PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"
if [[ -n "${PROJECT_NUMBER}" ]]; then
  echo "==> Ensuring Compute Engine system agent has permission for nightly Instance Schedule..."
  gcloud projects add-iam-policy-binding "${GCP_PROJECT_ID}" \
    --member="serviceAccount:service-${PROJECT_NUMBER}@compute-system.iam.gserviceaccount.com" \
    --role="roles/compute.instanceAdmin.v1" \
    --quiet >/dev/null || echo "[WARN] Could not bind roles/compute.instanceAdmin.v1 automatically; verify Instance Schedule IAM in Console."
fi

if [[ "${MODE}" == "gpu" ]]; then
  echo "==> Checking NVIDIA L4 quota in ${GCP_REGION}..."
  gcloud compute regions describe "${GCP_REGION}" \
    --format="table(quotas.filter(metric:NVIDIA_L4_GPUS OR metric:PREEMPTIBLE_NVIDIA_L4_GPUS OR metric:GPUS_ALL_REGIONS):format='table(metric,limit,usage)')" \
    || true
fi

# Create nightly hard-stop Instance Schedule (02:00 ICT = 19:00 UTC)
if ! gcloud compute resource-policies describe "${SCHEDULE_NAME}" --region="${GCP_REGION}" >/dev/null 2>&1; then
  echo "==> Creating nightly hard-stop schedule (${SCHEDULE_NAME}: ${NIGHTLY_STOP_CRON_UTC} UTC)..."
  gcloud compute resource-policies create instance-schedule "${SCHEDULE_NAME}" \
    --region="${GCP_REGION}" \
    --vm-stop-schedule="${NIGHTLY_STOP_CRON_UTC}" \
    --timezone="UTC" \
    --description="Hard nightly cutoff at 02:00 ICT to protect $100/mo Ultra credits"
fi

# Create persistent boot disk independently so it survives CPU <-> GPU VM shell swaps
if gcloud compute disks describe "${VM_DISK_NAME}" --zone="${GCP_ZONE}" >/dev/null 2>&1; then
  echo "==> Persistent boot disk ${VM_DISK_NAME} already exists in ${GCP_ZONE}."
else
  echo "==> Creating persistent boot disk ${VM_DISK_NAME} (${VM_DISK_SIZE_GB}GB ${VM_DISK_TYPE})..."
  gcloud compute disks create "${VM_DISK_NAME}" \
    --zone="${GCP_ZONE}" \
    --size="${VM_DISK_SIZE_GB}GB" \
    --type="${VM_DISK_TYPE}" \
    --image-family="${VM_IMAGE_FAMILY}" \
    --image-project="${VM_IMAGE_PROJECT}"
fi

# Create Headless Spot VM attaching the persistent disk with auto-delete=no
if gcloud compute instances describe "${VM_NAME}" --zone="${GCP_ZONE}" >/dev/null 2>&1; then
  echo "==> VM ${VM_NAME} already exists in ${GCP_ZONE}. Use ./switch_vm_mode.sh [cpu|gpu] to change mode."
else
  echo "==> Creating Headless Agent Spot VM ${VM_NAME} [mode=${MODE}, type=${MACHINE_TYPE}, tier=${GCP_NETWORK_TIER}]..."
  gcloud compute instances create "${VM_NAME}" \
    --zone="${GCP_ZONE}" \
    --machine-type="${MACHINE_TYPE}" \
    --provisioning-model=SPOT \
    --instance-termination-action=STOP \
    --maintenance-policy=TERMINATE \
    --network-interface="network-tier=${GCP_NETWORK_TIER},subnet=default" \
    --disk="name=${VM_DISK_NAME},device-name=${VM_DISK_NAME},mode=rw,boot=yes,auto-delete=no" \
    --tags="headless-agent-vm" \
    --resource-policies="${SCHEDULE_NAME}" \
    --scopes="https://www.googleapis.com/auth/cloud-platform" \
    --metadata="enable-oslogin=FALSE,idle-timeout-minutes=${IDLE_TIMEOUT_MINUTES}"
fi

echo ""
echo "========================================================================"
echo "HEADLESS AGENT VM READY (mode=${MODE}, ${MACHINE_TYPE})!"
echo "========================================================================"
echo "1. SSH into VM to run one-time bootstrap:"
echo "   gcloud compute ssh ${VM_NAME} --zone=${GCP_ZONE}"
echo "2. Switch CPU (~$0.05/hr) <-> GPU L4 (~$0.52/hr) anytime keeping 100% of disk data:"
echo "   ./switch_vm_mode.sh cpu"
echo "   ./switch_vm_mode.sh gpu"
echo "3. Set Billing Budget Alerts ($50 / $80 / $95) in Cloud Console -> Billing -> Budgets & alerts."
