$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")

$BackupRoot = "C:\GOOGLE ANGET\Cloudflare_備份"
$D1Dir = Join-Path $BackupRoot "D1"
$R2Dir = Join-Path $BackupRoot "R2"

New-Item -ItemType Directory -Force -Path $D1Dir | Out-Null
New-Item -ItemType Directory -Force -Path $R2Dir | Out-Null

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  Cloudflare 全資料庫 (D1) + 照片 (R2) 不重複備份" -ForegroundColor Cyan
Write-Host "  備份路徑: $BackupRoot" -ForegroundColor Gray
Write-Host "==================================================" -ForegroundColor Cyan

# 1. D1 備份：先清除上一份 .sql，再自動抓全部 D1 資料庫（不重複堆疊）
Write-Host "`n[1/2] 正在清除舊 D1 備份並匯出全部 D1 資料庫..." -ForegroundColor Yellow
Get-ChildItem -Path $D1Dir -Filter "*.sql" -ErrorAction SilentlyContinue | Remove-Item -Force

$d1Json = npx wrangler d1 list --json 2>$null | Out-String
try {
    $d1List = $d1Json | ConvertFrom-Json
} catch {
    $d1List = @()
}

if (-not $d1List -or $d1List.Count -eq 0) {
    $d1List = @(
        @{ name = "event-checkin-db" },
        @{ name = "hs-material-report-db" },
        @{ name = "storage-rack-db" },
        @{ name = "weather-monitor-db" },
        @{ name = "qc-db" },
        @{ name = "egups-db" }
    )
}
foreach ($db in $d1List) {
    $dbName = $db.name
    $outFile = Join-Path $D1Dir "$dbName.sql"
    Write-Host "  -> 匯出 D1: $dbName ..." -NoNewline
    npx wrangler d1 export $dbName --remote --output="$outFile" 2>&1 | Out-Null
    if (Test-Path $outFile) {
        $sizeKB = [math]::Round((Get-Item $outFile).Length / 1KB, 1)
        Write-Host " 完成 ($sizeKB KB)" -ForegroundColor Green
    } else {
        Write-Host " 失敗" -ForegroundColor Red
    }
}

# 2. R2 備份：增量比對（本地已存在且大小相同就跳過，不重複下載）
Write-Host "`n[2/2] 正在檢查並增量備份 R2 照片..." -ForegroundColor Yellow
$r2Json = npx wrangler r2 bucket list --json 2>$null | Out-String
try {
    $r2List = $r2Json | ConvertFrom-Json
} catch {
    $r2List = @()
}

if (-not $r2List -or $r2List.Count -eq 0) {
    $r2List = @(
        @{ name = "coa-check-photos" },
        @{ name = "recycle-photos" },
        @{ name = "training-materials" }
    )
}
foreach ($b in $r2List) {
    $bucketName = $b.name
    $bucketDir = Join-Path $R2Dir $bucketName
    New-Item -ItemType Directory -Force -Path $bucketDir | Out-Null

    if (Get-Command rclone -ErrorAction SilentlyContinue) {
        Write-Host "  -> 使用 rclone copy 增量備份 R2 Bucket: $bucketName" -ForegroundColor Cyan
        rclone copy "r2:$bucketName" "$bucketDir" --progress
    } else {
        Write-Host "  -> Bucket [$bucketName]：找不到 rclone，請確認已安裝。" -ForegroundColor Red
    }
}

Write-Host "`n✅ 備份作業結束！" -ForegroundColor Green
