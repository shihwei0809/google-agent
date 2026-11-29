@echo off
cd /d "%~dp0"
title Deploy Edu Video PWA to Cloudflare Pages + D1
set NODE_OPTIONS=--use-system-ca

echo [1/4] Checking wrangler CLI...
where wrangler >nul 2>&1
if errorlevel 1 (
    echo Installing wrangler...
    call npm install -g wrangler
)

echo [2/4] Staging files to ASCII temp directory...
set STAGE=%TEMP%\edu_video_cf_stage
if exist "%STAGE%" rmdir /s /q "%STAGE%"
robocopy "%cd%" "%STAGE%" /E /XD .wrangler node_modules .git >nul

pushd "%STAGE%"
echo [3/4] Applying D1 schema (hs-material-report-db)...
call wrangler d1 execute hs-material-report-db --remote --file=schema.sql --yes

echo [4/4] Deploying to Cloudflare Pages (edu-video-pwa)...
call wrangler pages deploy public --project-name=edu-video-pwa
popd
pause
