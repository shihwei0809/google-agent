@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   AI 雲端辦公室 - Cloudflare Pages 一鍵部署
echo ============================================
call npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql
call npx wrangler pages deploy public --project-name=ai-cloud-office --branch=main --commit-dirty=true
echo.
echo 部署完成！網址：https://ai-cloud-office-f3z.pages.dev
pause
