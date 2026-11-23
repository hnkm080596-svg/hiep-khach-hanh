#!/usr/bin/env bash
# Provisions the Google Compute Engine Spot GPU Workstation in asia-southeast1 (Singapore).
# Designed to run directly inside Google Cloud Shell (browser) so zero local tools are needed.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${1:-${SCRIPT_DIR}/cloud.env}"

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

echo "==> Configuring gcloud project: ${GCP_PROJECT_ID} (${GCP_REGION}/${GCP_ZONE})"
gcloud config set project "${GCP_PROJECT_ID}"
gcloud config set compute/region "${GCP_REGION}"
gcloud config set compute/zone "${GCP_ZONE}"

echo "==> Enabling Compute Engine API..."
gcloud services enable compute.googleapis.com

echo "==> Checking NVIDIA L4 quota in ${GCP_REGION}..."
gcloud compute regions describe "${GCP_REGION}" \
  --format="table(quotas.filter(metric:NVIDIA_L4_GPUS OR metric:PREEMPTIBLE_NVIDIA_L4_GPUS OR metric:GPUS_ALL_REGIONS):format='table(metric,limit,usage)')" \
  || true

echo ""
echo "[NOTE] Ensure NVIDIA_L4_GPUS or PREEMPTIBLE_NVIDIA_L4_GPUS limit >= 1 before creating the VM."

# Optional Firewall setup (skipped when using Tailscale zero-port mode)
if [[ "${ACCESS_MODE:-tailscale}" == "ip" ]]; then
  if [[ -z "${ALLOWED_HOME_CIDR:-}" ]]; then
    echo "[ERROR] ACCESS_MODE=ip requires ALLOWED_HOME_CIDR (e.g. 203.0.113.10/32)."
    exit 1
  fi
  FW_NAME="allow-sunshine-home"
  if ! gcloud compute firewall-rules describe "${FW_NAME}" >/dev/null 2>&1; then
    echo "==> Creating restricted Sunshine/Moonlight firewall rule for ${ALLOWED_HOME_CIDR}..."
    gcloud compute firewall-rules create "${FW_NAME}" \
      --direction=INGRESS \
      --priority=1000 \
      --network=default \
      --action=ALLOW \
      --rules=tcp:47984,tcp:47989,tcp:47990,tcp:48010,udp:47998-48000,udp:48002,udp:48010 \
      --source-ranges="${ALLOWED_HOME_CIDR}" \
      --target-tags="sunshine-host"
  fi
  VM_TAGS="sunshine-host"
else
  echo "==> ACCESS_MODE=tailscale: Zero public Sunshine ports opened (encrypted WireGuard mesh)."
  VM_TAGS="tailscale-dev-vm"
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

# Provision Spot VM g2-standard-4 (1x NVIDIA L4 24GB, Standard Network Tier = 200 GiB free egress)
if gcloud compute instances describe "${VM_NAME}" --zone="${GCP_ZONE}" >/dev/null 2>&1; then
  echo "==> VM ${VM_NAME} already exists in ${GCP_ZONE}."
else
  echo "==> Creating Spot VM ${VM_NAME} (${VM_MACHINE_TYPE}, ${GCP_NETWORK_TIER} tier)..."
  gcloud compute instances create "${VM_NAME}" \
    --zone="${GCP_ZONE}" \
    --machine-type="${VM_MACHINE_TYPE}" \
    --provisioning-model=SPOT \
    --instance-termination-action=STOP \
    --maintenance-policy=TERMINATE \
    --network-interface="network-tier=${GCP_NETWORK_TIER},subnet=default" \
    --boot-disk-size="${VM_DISK_SIZE_GB}GB" \
    --boot-disk-type="${VM_DISK_TYPE}" \
    --image-family="${VM_IMAGE_FAMILY}" \
    --image-project="${VM_IMAGE_PROJECT}" \
    --tags="${VM_TAGS}" \
    --resource-policies="${SCHEDULE_NAME}" \
    --scopes="https://www.googleapis.com/auth/cloud-platform" \
    --metadata="enable-oslogin=FALSE,idle-timeout-minutes=${IDLE_TIMEOUT_MINUTES}"
fi

echo ""
echo "========================================================================"
echo "PROVISIONING COMPLETE!"
echo "========================================================================"
echo "1. Grant Compute Engine default service agent permission for Instance Schedule if prompted in Console."
echo "2. SSH into your VM to run the one-time bootstrap:"
echo "   gcloud compute ssh ${VM_NAME} --zone=${GCP_ZONE}"
echo "3. Set Billing Budget Alerts ($50 / $80 / $95) in Cloud Console -> Billing -> Budgets & alerts."
echo "4. Always stop when idle (watchdog also enforces ${IDLE_TIMEOUT_MINUTES}m auto-shutdown):"
echo "   gcloud compute instances stop ${VM_NAME} --zone=${GCP_ZONE}"
