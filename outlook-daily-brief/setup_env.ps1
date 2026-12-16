# Outlook 365 每日信件重點整理 → Teams 推播 一鍵環境安裝腳本
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Outlook Daily Brief -> Teams 環境檢查與安裝" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 1. 檢查 Python
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] 找不到 Python，請先安裝 Python 3.10+" -ForegroundColor Red
    exit 1
}
python --version

# 2. 安裝必要套件（僅安裝缺少的）
$packages = @(
    @{ Import = "win32com.client"; Pip = "pywin32" },
    @{ Import = "google.genai";    Pip = "google-genai" },
    @{ Import = "requests";        Pip = "requests" },
    @{ Import = "dotenv";          Pip = "python-dotenv" }
)

foreach ($pkg in $packages) {
    python -c "import $($pkg.Import)" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[INSTALL] 安裝 $($pkg.Pip)..." -ForegroundColor Yellow
        python -m pip install $pkg.Pip
    } else {
        Write-Host "[OK] 已安裝 $($pkg.Pip)" -ForegroundColor Green
    }
}

# 3. 檢查 .env
if (-not (Test-Path "$PSScriptRoot\.env")) {
    Copy-Item "$PSScriptRoot\.env.example" "$PSScriptRoot\.env"
    Write-Host "[INFO] 已建立 .env，請編輯填入 TEAMS_WEBHOOK_URL 與 GEMINI_API_KEYS。" -ForegroundColor Yellow
} else {
    Write-Host "[OK] 已偵測到 .env 設定檔" -ForegroundColor Green
}

Write-Host "`n環境準備完成！可執行 .\run_brief.bat 測試，或執行 .\setup_schedule.ps1 設定每日 08:30 自動排程。" -ForegroundColor Cyan
