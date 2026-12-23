# IPA 儲槽作業日報自動同步系統 — 一鍵環境安裝腳本
$ErrorActionPreference = "Stop"
$ScriptDir = $PSScriptRoot

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  IPA 儲槽作業日報自動同步系統 — 環境初始化" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 1. 檢查 Python
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) {
    Write-Host "[ERROR] 未偵測到 Python，請先安裝 Python 3.10+！" -ForegroundColor Red
    exit 1
}
Write-Host "[OK] Python: $($py.Source)" -ForegroundColor Green

# 2. 安裝相依套件
Write-Host "[INFO] 安裝 requirements.txt 相依套件..." -ForegroundColor Yellow
& python -m pip install --upgrade -r (Join-Path $ScriptDir "requirements.txt")

# 3. 檢查 .env
$envFile = Join-Path $ScriptDir ".env"
$envExample = Join-Path $ScriptDir ".env.example"
if (-not (Test-Path $envFile) -and (Test-Path $envExample)) {
    Copy-Item $envExample $envFile
    Write-Host "[WARN] 已建立 .env 範本，請確認 TEAMS_WEBHOOK_URL 設定。" -ForegroundColor Yellow
}

# 4. 檢查 O 槽連線
$oDrive = "O:\各單位對外\資材部對外\!儲槽作業日報\儲槽作業日報"
if (Test-Path $oDrive) {
    Write-Host "[OK] O 槽路徑可正常讀取：$oDrive" -ForegroundColor Green
} else {
    Write-Host "[WARN] 目前偵測不到 O 槽路徑：$oDrive（請確認公司內網連線）" -ForegroundColor Yellow
}

Write-Host "`n[DONE] 環境設定完成！接著可執行 .\setup_schedule.ps1 註冊每日 08:10 排程。" -ForegroundColor Green
