# 優缺失巡檢記錄系統 - 一鍵環境檢查與安裝腳本
$ErrorActionPreference = "Continue"
Write-Host "=== 優缺失巡檢記錄系統 (inspection-log-pwa) 環境檢查 ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[警告] 尚未安裝 Node.js，請至 https://nodejs.org/ 下載安裝。" -ForegroundColor Yellow
} else {
    Write-Host "[OK] Node.js: $(node -v)" -ForegroundColor Green
}

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Host "[警告] 尚未安裝 Python 3，請至 https://www.python.org/downloads/ 下載安裝。" -ForegroundColor Yellow
} else {
    Write-Host "[OK] Python: $(python --version)" -ForegroundColor Green
    python -c "import docx" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "安裝 python-docx..." -ForegroundColor Cyan
        python -m pip install python-docx
    }
    python -c "import PIL" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "安裝 Pillow..." -ForegroundColor Cyan
        python -m pip install pillow
    }
}

Write-Host "檢查 Wrangler 登入狀態..." -ForegroundColor Cyan
npx wrangler whoami
Write-Host "=== 環境檢查完成 ===" -ForegroundColor Green
