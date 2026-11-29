$ErrorActionPreference = "Stop"
Write-Host "=== 企業 SOP / WI 互動影音教學平台 環境檢查 ===" -ForegroundColor Cyan

if (Get-Command python -ErrorAction SilentlyContinue) {
    Write-Host "[OK] Python: $(python --version)" -ForegroundColor Green
    python -c "import docx" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[INFO] 安裝 python-docx..." -ForegroundColor Yellow
        python -m pip install python-docx
    } else {
        Write-Host "[OK] python-docx 已安裝" -ForegroundColor Green
    }
} else {
    Write-Host "[WARN] 未偵測到 Python，請先安裝 Python 3.10+" -ForegroundColor Red
}

if (Get-Command node -ErrorAction SilentlyContinue) {
    Write-Host "[OK] Node.js: $(node --version)" -ForegroundColor Green
} else {
    Write-Host "[WARN] 未偵測到 Node.js" -ForegroundColor Red
}

if (Get-Command wrangler -ErrorAction SilentlyContinue) {
    Write-Host "[OK] Wrangler: $(wrangler --version)" -ForegroundColor Green
} else {
    Write-Host "[INFO] 安裝全域 wrangler CLI..." -ForegroundColor Yellow
    npm install -g wrangler
}

Write-Host "環境檢查完成！" -ForegroundColor Cyan
