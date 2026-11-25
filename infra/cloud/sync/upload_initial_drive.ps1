# One-time migration script to upload heavy local assets & full reference game archives to 60 TiB Google Drive.
# Uses rclone so transfers are resumable, checksum-verified, and do NOT modify or delete local files.
#
# Prerequisites on Windows Thin Client (one-time only):
#   winget install Rclone.Rclone
#   rclone config create gdrive drive scope=drive
#
# Usage:
#   .\upload_initial_drive.ps1 -DryRun
#   .\upload_initial_drive.ps1
#   .\upload_initial_drive.ps1 -IncludeAllArchives
#     Uploads art-source (0.4 GB), public/assets (1.0 GB), work (14.8 GB),
#     full Co Long (27.5 GB), full Quy Coc Bat Hoang / QCBH (28.3 GB), and full Wandering Sword (6.2 GB).

param(
    [string]$RcloneRemote = "gdrive",
    [string]$DriveRootFolder = "HiepKhachHanh_Cloud",
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path,
    [string]$GuLongPath = "E:\AS555\Gu.Long.Fengyun.Lu.v20240329-GoldBerg",
    [string]$QcbhPath = "E:\Main\steamapps\common\QCBH",
    [string]$WanderingSwordPath = "E:\Games\Wandering Sword",
    [switch]$IncludeRawWork,
    [switch]$IncludeGuLong,
    [switch]$IncludeQcbh,
    [switch]$IncludeWanderingSword,
    [switch]$IncludeAllArchives,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if ($IncludeAllArchives) {
    $IncludeRawWork = $true
    $IncludeGuLong = $true
    $IncludeQcbh = $true
    $IncludeWanderingSword = $true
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
        "00_raw_archives/gulong_full",
        "00_raw_archives/qcbh",
        "00_raw_archives/wandering_sword",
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

# 4. Full reference game archives (Co Long 27.5 GB, Quy Coc Bat Hoang 28.3 GB, Wandering Sword 6.2 GB)
if ($IncludeGuLong) {
    Invoke-Upload $GuLongPath "00_raw_archives/gulong_full" "Full Co Long game (27.5 GB)"
} else {
    Write-Host "[INFO] Skipped Full Co Long (27.5 GB). Pass -IncludeGuLong or -IncludeAllArchives to include." -ForegroundColor Yellow
}

if ($IncludeQcbh) {
    Invoke-Upload $QcbhPath "00_raw_archives/qcbh" "Full Quy Coc Bat Hoang / QCBH game (28.3 GB)"
} else {
    Write-Host "[INFO] Skipped Full QCBH (28.3 GB). Pass -IncludeQcbh or -IncludeAllArchives to include." -ForegroundColor Yellow
}

if ($IncludeWanderingSword) {
    Invoke-Upload $WanderingSwordPath "00_raw_archives/wandering_sword" "Full Wandering Sword game (6.2 GB)"
} else {
    Write-Host "[INFO] Skipped Full Wandering Sword (6.2 GB). Pass -IncludeWanderingSword or -IncludeAllArchives to include." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Done! Verify Drive folder layout with: rclone lsd ${remoteBase}" -ForegroundColor Green
