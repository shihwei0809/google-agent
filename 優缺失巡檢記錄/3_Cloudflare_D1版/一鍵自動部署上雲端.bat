@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================================
echo   優缺失巡檢記錄系統 (inspection-log-pwa)
echo   Cloudflare Pages + D1 一鍵部署
echo ========================================================
echo.
echo [1/2] 套用 D1 資料表 Schema 至 hs-material-report-db...
call npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql
if %errorlevel% neq 0 (
    echo [錯誤] D1 Schema 套用失敗！
    pause
    exit /b 1
)
echo.
echo [2/2] 部署至 Cloudflare Pages (inspection-log-pwa)...
call npx wrangler pages deploy public --project-name=inspection-log-pwa --commit-dirty=true
if %errorlevel% neq 0 (
    echo [錯誤] Cloudflare Pages 部署失敗！
    pause
    exit /b 1
)
echo.
echo ✅ 部署完成！正式網址：https://inspection-log-pwa.pages.dev
pause
