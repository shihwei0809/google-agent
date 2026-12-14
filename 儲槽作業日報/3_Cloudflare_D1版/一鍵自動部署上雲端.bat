@echo off
chcp 65001 >nul
set NODE_OPTIONS=--use-system-ca
set TMP_DIR=C:\temp\tank-daily-trend-deploy
if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"
xcopy "%~dp0*" "%TMP_DIR%\" /E /I /Y >nul
cd /d "%TMP_DIR%"
echo === Deploying tank-daily-trend to Cloudflare Pages ===
npx wrangler pages deploy public --project-name tank-daily-trend --commit-dirty=true
pause
