@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Deploying hs-work-hub to Cloudflare Pages ===
npx wrangler pages deploy public --project-name hs-work-hub --commit-dirty=true
pause
