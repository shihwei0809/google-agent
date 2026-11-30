param(
  [switch]$Deploy
)

$ErrorActionPreference = "Stop"
Write-Host "=== 萌車學霸大冒險 環境檢查與設定 ===" -ForegroundColor Cyan

# 1. Check Python & python-docx
if (Get-Command python -ErrorAction SilentlyContinue) {
  Write-Host "[OK] Python 已安裝" -ForegroundColor Green
  python -c "import docx" 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "正在安裝 python-docx..." -ForegroundColor Yellow
    pip install python-docx
  }
} else {
  Write-Host "[WARN] 未偵測到 Python，無法使用本機 PWA 測試伺服器與手冊產生器" -ForegroundColor Yellow
}

# 2. Check Node / Wrangler
if (-not (Get-Command wrangler -ErrorAction SilentlyContinue)) {
  Write-Host "正在安裝 wrangler CLI..." -ForegroundColor Yellow
  npm install -g wrangler
} else {
  Write-Host "[OK] Wrangler 已安裝" -ForegroundColor Green
}

if ($Deploy) {
  & "$PSScriptRoot\3_Cloudflare_D1版\一鍵自動部署上雲端.bat"
}
