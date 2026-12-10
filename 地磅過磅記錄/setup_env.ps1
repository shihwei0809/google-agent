param(
  [switch]$DeployCloudflare
)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
if ($DeployCloudflare) {
  & "$root\3_Cloudflare_D1版\setup_env.ps1" -InitSchema -DeployCloudflare
} else {
  Write-Host "本專案已內建離線版 (1_Web_網頁版\地磅過磅系統.html)，雙擊即可使用無須安裝 Python。" -ForegroundColor Green
  Write-Host "若需部署雲端版，請執行: .\setup_env.ps1 -DeployCloudflare" -ForegroundColor Yellow
}
