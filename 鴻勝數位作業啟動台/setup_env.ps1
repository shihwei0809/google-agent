param(
  [switch]$InitDb,
  [switch]$Deploy
)
$ErrorActionPreference = "Stop"
Write-Host "=== 鴻勝數位作業啟動台 (hs-work-hub) 環境檢測 ===" -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "請先安裝 Node.js" }
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { throw "找不到 npx" }
Write-Host "[OK] Node.js $(node -v)" -ForegroundColor Green

$d1Dir = Join-Path $PSScriptRoot "3_Cloudflare_D1版"
if ($InitDb) {
  Set-Location $d1Dir
  npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql
}
if ($Deploy) {
  Set-Location $d1Dir
  npx wrangler pages deploy public --project-name hs-work-hub --commit-dirty=true
}
Write-Host "=== 完成 ===" -ForegroundColor Green
