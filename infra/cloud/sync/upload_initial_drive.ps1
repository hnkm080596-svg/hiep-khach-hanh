# One-time migration script to upload heavy local assets to 30 TB Google Drive.
# Uses rclone so transfers are resumable, checksum-verified, and do NOT touch local files.
#
# Prerequisites on Windows Thin Client (one-time only):
#   winget install Rclone.Rclone
#   rclone config   # Create remote named "gdrive" (type: Google Drive)
#
# Usage:
#   .\upload_initial_drive.ps1 -DryRun
#   .\upload_initial_drive.ps1

param(
    [string]$RcloneRemote = "gdrive",
    [string]$DriveRootFolder = "HiepKhachHanh_Cloud",
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path,
    [switch]$IncludeRawWork,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
    Write-Error "rclone is not installed. Run: winget install Rclone.Rclone"
    exit 1
}

$remoteBase = "${RcloneRemote}:${DriveRootFolder}"
$commonFlags = @(
    "--progress",
    "--transfers", "8",
    "--checkers", "16",
    "--fast-list",
    "--drive-chunk-size", "64M"
)
if ($DryRun) {
    $commonFlags += "--dry-run"
    Write-Host "[DRY-RUN] No files will be uploaded." -ForegroundColor Yellow
}

function Invoke-Upload($localPath, $remoteSubPath, $label) {
    if (-not (Test-Path $localPath)) {
        Write-Host "[SKIP] $label not found at $localPath" -ForegroundColor DarkGray
        return
    }
    $dest = "${remoteBase}/${remoteSubPath}"
    Write-Host "==> Uploading $label -> $dest" -ForegroundColor Cyan
    & rclone copy $localPath $dest @commonFlags
    if ($LASTEXITCODE -ne 0) {
        throw "rclone copy failed for $label (exit $LASTEXITCODE)"
    }
}

# Create canonical Colab & backup directories on Drive
if (-not $DryRun) {
    foreach ($sub in @(
        "00_raw_archives/bundles",
        "00_raw_archives/toolchains",
        "01_art_source",
        "02_colab_jobs/inbox",
        "02_colab_jobs/outbox",
        "02_colab_jobs/logs",
        "03_published_assets",
        "04_unity_builds",
        "05_backups"
    )) {
        & rclone mkdir "${remoteBase}/${sub}"
    }
}

# 1. Art source (~389 MB)
Invoke-Upload (Join-Path $RepoRoot "art-source") "01_art_source" "art-source"

# 2. Published game assets (~985 MB)
Invoke-Upload (Join-Path $RepoRoot "public\assets") "03_published_assets" "public/assets"

# 3. Optional raw pipeline work folder (~14.8 GB) - pass -IncludeRawWork to upload
if ($IncludeRawWork) {
    Invoke-Upload (Join-Path $RepoRoot "tools\wuxia-sprite-pipeline\work") "00_raw_archives/wuxia-sprite-pipeline-work" "wuxia-sprite-pipeline/work (14.8 GB)"
} else {
    Write-Host "[INFO] Skipped tools/wuxia-sprite-pipeline/work (14.8 GB). Re-run with -IncludeRawWork when ready to archive it." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Done! Verify Drive folder layout with: rclone lsd ${remoteBase}" -ForegroundColor Green
