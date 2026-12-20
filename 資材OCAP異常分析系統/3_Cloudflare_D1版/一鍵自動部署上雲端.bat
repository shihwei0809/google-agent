@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================================
echo   資材 OCAP 異常通報與常態化分析系統 (material-ocap-pwa)
echo   Cloudflare Pages + D1 一鍵自動部署
echo ========================================================
echo.
set STAGE_DIR=%TEMP%\material_ocap_cf_stage
echo [1/3] 建立純英文暫存部署目錄（避開 wrangler 中文路徑閃退）...
if exist "%STAGE_DIR%" rmdir /s /q "%STAGE_DIR%"
robocopy "%~dp0." "%STAGE_DIR%" /E /XD .wrangler node_modules .git >nul

pushd "%STAGE_DIR%"
echo [2/3] 套用 D1 資料表 Schema 至 hs-material-report-db...
call npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql
if %errorlevel% neq 0 (
    echo [錯誤] D1 Schema 套用失敗！（若在公司內網被擋，請切換手機熱點重試）
    popd
    pause
    exit /b 1
)

echo.
echo [3/3] 部署至 Cloudflare Pages (material-ocap-pwa)...
call npx wrangler pages deploy public --project-name=material-ocap-pwa --commit-dirty=true
if %errorlevel% neq 0 (
    echo [錯誤] Cloudflare Pages 部署失敗！
    popd
    pause
    exit /b 1
)
popd

echo.
echo ✅ 部署完成！正式網址：https://material-ocap-pwa.pages.dev
pause
