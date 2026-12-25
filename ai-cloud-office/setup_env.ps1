# AI 雲端辦公室 - 一鍵環境檢查與部署腳本
$ErrorActionPreference = "Stop"

Write-Host "=== 檢查 Node.js 與 Wrangler 環境 ===" -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "❌ 尚未安裝 Node.js，請先至 https://nodejs.org 安裝 LTS 版本。" -ForegroundColor Red
  exit 1
}
Write-Host "✅ Node.js: $(node -v)" -ForegroundColor Green

npx wrangler whoami
if ($LASTEXITCODE -ne 0) {
  Write-Host "⚠️ 尚未登入 Cloudflare，正在開啟登入流程..." -ForegroundColor Yellow
  npx wrangler login
}

Set-Location "$PSScriptRoot\3_Cloudflare_D1版"
Write-Host "=== 同步遠端 D1 Schema (off_*) ===" -ForegroundColor Cyan
npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql

Write-Host "=== 部署至 Cloudflare Pages (ai-cloud-office) ===" -ForegroundColor Cyan
npx wrangler pages deploy public --project-name=ai-cloud-office --branch=main --commit-dirty=true
Write-Host "🎉 完成！網址：https://ai-cloud-office-f3z.pages.dev" -ForegroundColor Green
