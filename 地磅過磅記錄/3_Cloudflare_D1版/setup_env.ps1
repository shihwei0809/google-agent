param(
  [switch]$DeployCloudflare,
  [switch]$InitSchema
)

$ErrorActionPreference = 'Stop'
$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not $InitSchema -and -not $DeployCloudflare) {
  Write-Host 'Usage: .\setup_env.ps1 [-InitSchema] [-DeployCloudflare]' -ForegroundColor Yellow
  exit 0
}

$tmp = Join-Path $env:TEMP 'wb_cf_deploy_tmp'
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
robocopy $srcDir $tmp /E /XD .wrangler node_modules | Out-Null
if ($LASTEXITCODE -ge 8) {
  throw "robocopy failed with exit code $LASTEXITCODE"
}

Push-Location $tmp
$prevErr = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  if ($InitSchema) {
    Write-Host 'Initializing wb_* tables in hs-material-report-db...' -ForegroundColor Cyan
    npx wrangler d1 execute hs-material-report-db --remote --yes --file="schema.sql"
    if ($LASTEXITCODE -ne 0) {
      throw "wrangler d1 execute failed with exit code $LASTEXITCODE"
    }
  }

  if ($DeployCloudflare) {
    Write-Host 'Ensuring Cloudflare Pages project weighbridge-log-system exists...' -ForegroundColor Cyan
    npx wrangler pages project create weighbridge-log-system --production-branch=main | Out-Null
    $global:LASTEXITCODE = 0
    Write-Host 'Deploying weighbridge-log-system to Cloudflare Pages...' -ForegroundColor Cyan
    npx wrangler pages deploy public --project-name=weighbridge-log-system --branch=main --commit-dirty=true
    if ($LASTEXITCODE -ne 0) {
      throw "wrangler pages deploy failed with exit code $LASTEXITCODE"
    }
  }
} finally {
  $ErrorActionPreference = $prevErr
  Pop-Location
}
