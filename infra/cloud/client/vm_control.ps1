# Lightweight Windows Thin Client controller for Dual-Mode Headless GCE Spot VM.
# Supports starting, stopping, status check, SSH, and safe swapping between:
#   - CPU Spot (e2-standard-4, ~$0.05/hr): daily Swarm /teamwork, UnityPy, code, GLB packing
#   - GPU Spot (g2-standard-4 L4, ~$0.52/hr): Unity -batchmode (Graphics.Blit), Blender EEVEE, WebGL GPU
#
# Usage:
#   .\vm_control.ps1 status
#   .\vm_control.ps1 start
#   .\vm_control.ps1 stop
#   .\vm_control.ps1 switch-cpu
#   .\vm_control.ps1 switch-gpu
#   .\vm_control.ps1 ssh

param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("start", "stop", "status", "ssh", "ip", "switch-cpu", "switch-gpu")]
    [string]$Action,
    [string]$EnvFile = (Join-Path $PSScriptRoot "..\gcp\cloud.env")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $EnvFile)) {
    $EnvFile = Join-Path $PSScriptRoot "..\gcp\cloud.env.example"
    Write-Host "[INFO] Using cloud.env.example defaults. Create infra/cloud/gcp/cloud.env with your GCP_PROJECT_ID." -ForegroundColor Yellow
}

$cfg = @{}
Get-Content $EnvFile | ForEach-Object {
    if ($_ -match '^\s*([A-Z0-9_]+)="?([^"#]*)"?') {
        $cfg[$matches[1]] = $matches[2].Trim()
    }
}

$project  = $cfg["GCP_PROJECT_ID"]
$zone     = $cfg["GCP_ZONE"]
$vm       = $cfg["VM_NAME"]
$disk     = if ($cfg["VM_DISK_NAME"]) { $cfg["VM_DISK_NAME"] } else { "hkh-agent-disk" }
$cpuType  = if ($cfg["VM_CPU_MACHINE_TYPE"]) { $cfg["VM_CPU_MACHINE_TYPE"] } else { "e2-standard-4" }
$gpuType  = if ($cfg["VM_GPU_MACHINE_TYPE"]) { $cfg["VM_GPU_MACHINE_TYPE"] } else { "g2-standard-4" }
$netTier  = if ($cfg["GCP_NETWORK_TIER"]) { $cfg["GCP_NETWORK_TIER"] } else { "STANDARD" }
$schedule = if ($cfg["SCHEDULE_NAME"]) { $cfg["SCHEDULE_NAME"] } else { "hkh-nightly-stop-ict" }
$idleMin  = if ($cfg["IDLE_TIMEOUT_MINUTES"]) { $cfg["IDLE_TIMEOUT_MINUTES"] } else { "15" }

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Host "[THIN CLIENT MODE] gcloud is not installed locally. Run this in Google Cloud Shell (https://shell.cloud.google.com):" -ForegroundColor Cyan
    switch ($Action) {
        "start"      { Write-Host "  gcloud compute instances start $vm --zone=$zone --project=$project" }
        "stop"       { Write-Host "  gcloud compute instances stop $vm --zone=$zone --project=$project" }
        "status"     { Write-Host "  gcloud compute instances describe $vm --zone=$zone --project=$project --format='table(name,status,machineType.basename(),networkInterfaces[0].accessConfigs[0].natIP)'" }
        "ip"         { Write-Host "  gcloud compute instances describe $vm --zone=$zone --project=$project --format='value(networkInterfaces[0].accessConfigs[0].natIP)'" }
        "ssh"        { Write-Host "  gcloud compute ssh $vm --zone=$zone --project=$project" }
        "switch-cpu" { Write-Host "  bash ~/hiep-khach-hanh/infra/cloud/gcp/switch_vm_mode.sh cpu" }
        "switch-gpu" { Write-Host "  bash ~/hiep-khach-hanh/infra/cloud/gcp/switch_vm_mode.sh gpu" }
    }
    exit 0
}

function Invoke-ModeSwitch([string]$targetMode, [string]$targetType) {
    # Verify persistent boot disk exists before touching anything
    & gcloud compute disks describe $disk --zone=$zone --project=$project --format="value(name)" 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Persistent boot disk '$disk' not found in $zone. Aborting."
    }

    # Check if VM currently exists (handles recovery cleanly if a prior GPU create hit Spot stockout)
    $currentType = & gcloud compute instances describe $vm --zone=$zone --project=$project --format="value(machineType.basename())" 2>$null
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($currentType)) {
        if ($currentType.Trim() -eq $targetType) {
            Write-Host "[INFO] $vm is already in $($targetMode.ToUpper()) mode ($targetType). Starting VM..." -ForegroundColor Green
            & gcloud compute instances start $vm --zone=$zone --project=$project
            return
        }

        Write-Host "==> Switching $vm ($($currentType.Trim()) -> $targetType) while preserving disk '$disk'..." -ForegroundColor Cyan
        & gcloud compute instances set-disk-auto-delete $vm --zone=$zone --project=$project --disk=$disk --no-auto-delete
        if ($LASTEXITCODE -ne 0) { throw "Failed to lock boot disk auto-delete=no; aborting switch." }

        & gcloud compute instances stop $vm --zone=$zone --project=$project --quiet
        & gcloud compute instances delete $vm --zone=$zone --project=$project --keep-disks=boot --quiet
        if ($LASTEXITCODE -ne 0) { throw "Failed to detach old VM shell." }
    } else {
        Write-Host "==> No existing VM shell found; re-attaching persistent disk '$disk' into $($targetMode.ToUpper()) mode ($targetType)..." -ForegroundColor Yellow
    }

    & gcloud compute instances create $vm `
        --zone=$zone `
        --project=$project `
        --machine-type=$targetType `
        --provisioning-model=SPOT `
        --instance-termination-action=STOP `
        --maintenance-policy=TERMINATE `
        --network-interface="network-tier=${netTier},subnet=default" `
        --disk="name=${disk},device-name=${disk},mode=rw,boot=yes,auto-delete=no" `
        --tags="headless-agent-vm" `
        --resource-policies=$schedule `
        --scopes="https://www.googleapis.com/auth/cloud-platform" `
        --metadata="enable-oslogin=FALSE,idle-timeout-minutes=${idleMin}"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] Failed to create $vm in $($targetMode.ToUpper()) mode ($targetType)." -ForegroundColor Red
        Write-Host "        Your persistent disk '$disk' is 100% SAFE." -ForegroundColor Yellow
        if ($targetMode -eq "gpu") {
            Write-Host "        Spot NVIDIA L4 may be out of stock in $zone. Recover immediately with: .\vm_control.ps1 switch-cpu" -ForegroundColor Yellow
        }
        exit 1
    }

    Write-Host "[OK] $vm is now running in $($targetMode.ToUpper()) mode ($targetType)." -ForegroundColor Green
}

switch ($Action) {
    "start" {
        Write-Host "==> Starting Spot VM $vm ($zone)..." -ForegroundColor Cyan
        & gcloud compute instances start $vm --zone=$zone --project=$project
    }
    "stop" {
        Write-Host "==> Stopping Spot VM $vm ($zone) to halt compute billing..." -ForegroundColor Yellow
        & gcloud compute instances stop $vm --zone=$zone --project=$project
    }
    "status" {
        & gcloud compute instances describe $vm --zone=$zone --project=$project `
            --format="table(name,status,machineType.basename(),scheduling.provisioningModel,networkInterfaces[0].accessConfigs[0].natIP)"
    }
    "ip" {
        & gcloud compute instances describe $vm --zone=$zone --project=$project `
            --format="value(networkInterfaces[0].accessConfigs[0].natIP)"
    }
    "ssh" {
        & gcloud compute ssh $vm --zone=$zone --project=$project
    }
    "switch-cpu" {
        Invoke-ModeSwitch "cpu" $cpuType
    }
    "switch-gpu" {
        Invoke-ModeSwitch "gpu" $gpuType
    }
}
