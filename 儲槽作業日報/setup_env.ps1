param([switch]$Deploy)
$ErrorActionPreference = "Stop"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "請先安裝 Node.js" }
Write-Host "[OK] Node.js $(node -v)" -ForegroundColor Green
if ($Deploy) {
  $tmp = "C:\temp\tank-daily-trend-deploy"
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  Copy-Item -Recurse (Join-Path $PSScriptRoot "3_Cloudflare_D1版") $tmp
  $env:NODE_OPTIONS = "--use-system-ca"
  Set-Location $tmp
  npx wrangler pages deploy public --project-name tank-daily-trend --commit-dirty=true
}
