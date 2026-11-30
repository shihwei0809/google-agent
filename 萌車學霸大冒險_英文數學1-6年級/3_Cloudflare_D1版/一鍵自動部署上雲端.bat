@echo off
cd /d "%~dp0"
setlocal
set NODE_OPTIONS=--use-system-ca
set STAGE=%TEMP%\chibi_race_cf_stage

echo [1/4] Preparing clean ASCII staging folder...
if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE%"
xcopy /E /I /Y "public" "%STAGE%\public" >nul
xcopy /E /I /Y "functions" "%STAGE%\functions" >nul
copy /Y "wrangler.toml" "%STAGE%\" >nul
copy /Y "schema.sql" "%STAGE%\" >nul

cd /d "%STAGE%"
echo [2/4] Applying D1 schema to hs-material-report-db...
call wrangler d1 execute hs-material-report-db --remote --file=schema.sql --yes

echo [3/4] Deploying to Cloudflare Pages (chibi-race-academy)...
call wrangler pages deploy public --project-name=chibi-race-academy --branch=main

echo [4/4] Done! URL: https://chibi-race-academy.pages.dev
pause
