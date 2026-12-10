param(
  [switch]$DeployCloudflare,
  [switch]$InitSchema
)

$ErrorActionPreference = 'Stop'
$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($InitSchema) {
  Write-Host 'Initializing wb_* tables in hs-material-report-db...' -ForegroundColor Cyan
  npx wrangler d1 execute hs-material-report-db --remote --file="$srcDir\schema.sql"
}

if ($DeployCloudflare) {
  $tmp = Join-Path $env:TEMP 'wb_cf_deploy_tmp'
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  robocopy $srcDir $tmp /E /XD .wrangler node_modules | Out-Null
  Push-Location $tmp
  try {
    Write-Host 'Deploying weighbridge-log-system to Cloudflare Pages...' -ForegroundColor Cyan
    npx wrangler pages deploy public --project-name=weighbridge-log-system
  } finally {
    Pop-Location
  }
} else {
  Write-Host 'Usage: .\setup_env.ps1 [-InitSchema] [-DeployCloudflare]' -ForegroundColor Yellow
}
