@echo off
chcp 65001 >nul
cd /d "%~dp0"

where npx >nul 2>&1
if errorlevel 1 (
    echo ❌ 未偵測到 Node.js / npx，請先安裝 Node.js LTS！
    start https://nodejs.org/
    pause
    exit /b 1
)

echo ☁️ 正在部署 N系列 BARCODE 入庫核對系統至 Cloudflare Pages...
echo (若首次使用請先在瀏覽器完成 wrangler login 授權)
npx wrangler pages deploy public --project-name n-series-barcode-receiving
if errorlevel 1 (
    echo.
    echo ⚠️ 若顯示未登入，請執行 npx wrangler login 後再試一次。
)
pause
