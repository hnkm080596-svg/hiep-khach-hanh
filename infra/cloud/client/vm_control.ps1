# Lightweight Windows Thin Client controller for GCE Singapore Spot GPU VM.
# Uses gcloud if installed locally, or prints exact Cloud Shell commands if zero-local-install is preferred.
#
# Usage:
#   .\vm_control.ps1 status
#   .\vm_control.ps1 start
#   .\vm_control.ps1 stop
#   .\vm_control.ps1 ssh

param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("start", "stop", "status", "ssh", "ip")]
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

$project = $cfg["GCP_PROJECT_ID"]
$zone    = $cfg["GCP_ZONE"]
$vm      = $cfg["VM_NAME"]

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Host "[THIN CLIENT MODE] gcloud is not installed locally. Run this in Google Cloud Shell (https://shell.cloud.google.com):" -ForegroundColor Cyan
    switch ($Action) {
        "start"  { Write-Host "  gcloud compute instances start $vm --zone=$zone --project=$project" }
        "stop"   { Write-Host "  gcloud compute instances stop $vm --zone=$zone --project=$project" }
        "status" { Write-Host "  gcloud compute instances describe $vm --zone=$zone --project=$project --format='value(status,networkInterfaces[0].accessConfigs[0].natIP)'" }
        "ip"     { Write-Host "  gcloud compute instances describe $vm --zone=$zone --project=$project --format='value(networkInterfaces[0].accessConfigs[0].natIP)'" }
        "ssh"    { Write-Host "  gcloud compute ssh $vm --zone=$zone --project=$project" }
    }
    exit 0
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
}
