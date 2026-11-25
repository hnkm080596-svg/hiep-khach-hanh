# One-time migration script to upload heavy local assets & external source bundles to 30 TB Google Drive.
# Uses rclone so transfers are resumable, checksum-verified, and do NOT modify or delete local files.
#
# Prerequisites on Windows Thin Client (one-time only):
#   winget install Rclone.Rclone
#   rclone config   # Create remote named "gdrive" (type: Google Drive)
#
# Usage:
#   .\upload_initial_drive.ps1 -DryRun
#   .\upload_initial_drive.ps1
#   .\upload_initial_drive.ps1 -IncludeAllArchives   # Also uploads work (14.8 GB), GuLong (23.1 GB), QCBH (28.3 GB)

param(
    [string]$RcloneRemote = "gdrive",
    [string]$DriveRootFolder = "HiepKhachHanh_Cloud",
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path,
    [string]$GuLongBundlesPath = "E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg\AssetBundles",
    [string]$QcbhPath = "E:\Main\steamapps\common\QCBH",
    [switch]$IncludeRawWork,
    [switch]$IncludeGuLong,
    [switch]$IncludeQcbh,
    [switch]$IncludeAllArchives,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if ($IncludeAllArchives) {
    $IncludeRawWork = $true
    $IncludeGuLong = $true
    $IncludeQcbh = $true
}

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

# Create canonical Drive directory hierarchy
if (-not $DryRun) {
    foreach ($sub in @(
        "00_raw_archives/bundles",
        "00_raw_archives/gulong_assetbundles",
        "00_raw_archives/qcbh",
        "00_raw_archives/toolchains",
        "01_art_source",
        "01_art_source/audio/flow_raw/bgm",
        "01_art_source/audio/flow_raw/ambient",
        "01_art_source/audio/flow_raw/combat",
        "01_art_source/audio/flow_raw/ui",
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
Invoke-Upload (Join-Path $RepoRoot "art-source") "01_art_source" "art-source (389 MB)"

# 2. Published game assets (~985 MB)
Invoke-Upload (Join-Path $RepoRoot "public\assets") "03_published_assets" "public/assets (985 MB)"

# 3. Raw pipeline work cache (~14.8 GB)
if ($IncludeRawWork) {
    Invoke-Upload (Join-Path $RepoRoot "tools\wuxia-sprite-pipeline\work") "00_raw_archives/wuxia-sprite-pipeline-work" "wuxia-sprite-pipeline/work (14.8 GB)"
} else {
    Write-Host "[INFO] Skipped work/ (14.8 GB). Pass -IncludeRawWork or -IncludeAllArchives to include." -ForegroundColor Yellow
}

# 4. External game source archives used by extraction agents (51.4 GB total)
if ($IncludeGuLong) {
    Invoke-Upload $GuLongBundlesPath "00_raw_archives/gulong_assetbundles" "GuLong AssetBundles (23.1 GB)"
} else {
    Write-Host "[INFO] Skipped GuLong AssetBundles (23.1 GB). Pass -IncludeGuLong or -IncludeAllArchives to include." -ForegroundColor Yellow
}

if ($IncludeQcbh) {
    Invoke-Upload $QcbhPath "00_raw_archives/qcbh" "QCBH source archive (28.3 GB)"
} else {
    Write-Host "[INFO] Skipped QCBH (28.3 GB). Pass -IncludeQcbh or -IncludeAllArchives to include." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Done! Verify Drive folder layout with: rclone lsd ${remoteBase}" -ForegroundColor Green
